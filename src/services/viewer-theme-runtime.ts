const VIEWER_APP_ID = 'chips-official.viewer';
const THEME_CSS_LAYER_ORDER = ['tokens', 'components', 'animations', 'icons'] as const;

type ThemeCssLayer = (typeof THEME_CSS_LAYER_ORDER)[number];

interface ThemeCurrentResponse {
  themeId?: string;
}

interface ThemeResolveResponse {
  resolvedThemeId?: string;
  mergedTokens?: Record<string, unknown>;
}

interface ThemeGetAllCssResponse {
  css?: Record<string, unknown>;
}

interface I18nGetCurrentResponse {
  locale?: string;
}

export interface ViewerThemeRuntimeSnapshot {
  themeId: string;
  css: string;
  tokens: Record<string, string>;
}

export type ViewerThemeRuntimeInvoke = <T = unknown>(
  namespace: string,
  action: string,
  params?: unknown,
) => Promise<T>;

function ensureString(value: unknown, fieldName: string): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value;
  }

  throw new Error(`Invalid runtime response: ${fieldName} must be a non-empty string.`);
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const source = value as Record<string, unknown>;
  const normalized: Record<string, string> = {};
  for (const [key, item] of Object.entries(source)) {
    if (typeof item === 'string' && item.trim().length > 0) {
      normalized[key] = item;
    }
  }

  return normalized;
}

function composeThemeCss(layers: Record<string, string>): string {
  const ordered = THEME_CSS_LAYER_ORDER.map((layer) => layers[layer]).filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );
  const extras = Object.entries(layers)
    .filter(([key, value]) => !THEME_CSS_LAYER_ORDER.includes(key as ThemeCssLayer) && value.trim().length > 0)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, value]) => value);

  return [...ordered, ...extras].join('\n');
}

export async function getViewerThemeRuntimeSnapshot(
  invoke: ViewerThemeRuntimeInvoke,
): Promise<ViewerThemeRuntimeSnapshot> {
  const appCurrent = await invoke<ThemeCurrentResponse>('theme', 'getCurrent', { appId: VIEWER_APP_ID });
  const globalCurrent = await invoke<ThemeCurrentResponse>('theme', 'getCurrent', {});

  const appThemeId = ensureString(appCurrent.themeId, 'theme.getCurrent(appId).themeId');
  const globalThemeId = ensureString(globalCurrent.themeId, 'theme.getCurrent(global).themeId');

  const [resolved, allCss] = await Promise.all([
    invoke<ThemeResolveResponse>('theme', 'resolve', {
      chain: {
        global: globalThemeId,
        app: appThemeId,
      },
    }),
    invoke<ThemeGetAllCssResponse>('theme', 'getAllCss', { appId: VIEWER_APP_ID }),
  ]);

  const resolvedThemeId = ensureString(resolved.resolvedThemeId, 'theme.resolve.resolvedThemeId');
  const tokens = toStringRecord(resolved.mergedTokens);
  const cssLayers = toStringRecord(allCss.css);

  return {
    themeId: resolvedThemeId,
    css: composeThemeCss(cssLayers),
    tokens,
  };
}

export async function getCurrentViewerLocale(
  invoke: ViewerThemeRuntimeInvoke,
): Promise<string> {
  const current = await invoke<I18nGetCurrentResponse>('i18n', 'getCurrent', {});
  return ensureString(current.locale, 'i18n.getCurrent.locale');
}

