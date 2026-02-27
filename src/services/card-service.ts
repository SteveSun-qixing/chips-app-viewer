import {
  CardParser,
  CardRenderManager,
  RendererFetcher,
  ResourceResolver,
  type ChipsCardPluginEntry,
  type CardMountResult,
  type IsolationMode,
  type ParsedCardData,
  type RendererCode,
} from '@chips/sdk';
import {
  CardRuntimeProtocolHost,
  type CardRuntimeProtocolSessionInput,
} from '@/services/card-runtime-protocol-host';
import { getViewerRuntimeGateway, type ViewerRuntimeGateway } from '@/services/viewer-runtime-gateway';

export interface CardRenderOptions {
  isolationMode?: IsolationMode;
  cardGap?: number;
  containerPadding?: number;
}

export interface ViewerCardService {
  parseCardBytes(data: Uint8Array): Promise<ParsedCardData>;
  renderParsedCard(
    cardData: ParsedCardData,
    container: HTMLElement,
    options?: CardRenderOptions,
  ): Promise<CardMountResult>;
  broadcastThemeChange(css: string, tokens: Record<string, string>, themeId?: string): void;
  broadcastLanguageChange(locale: string, vocabulary?: Record<string, string>, vocabularyVersion?: string): void;
  destroyCurrentCard(): void;
  destroy(): void;
}

const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

function isAbsoluteUrl(value: string): boolean {
  return URL_SCHEME_PATTERN.test(value);
}

function toFileUrl(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/');

  if (/^[a-zA-Z]:\//.test(normalized)) {
    return `file:///${encodeURI(normalized)}`;
  }

  if (normalized.startsWith('/')) {
    return `file://${encodeURI(normalized)}`;
  }

  return null;
}

async function resolveRendererUrl(
  runtimeGateway: Pick<ViewerRuntimeGateway, 'resolvePluginFileUrl'>,
  pluginEntry: ChipsCardPluginEntry,
): Promise<string | null> {
  const rendererPath = pluginEntry.rendererPath?.trim();
  if (!rendererPath) {
    return null;
  }

  if (isAbsoluteUrl(rendererPath)) {
    return rendererPath;
  }

  try {
    return await runtimeGateway.resolvePluginFileUrl(pluginEntry.pluginId, rendererPath);
  } catch {
    const fallbackFileUrl = toFileUrl(rendererPath);
    return fallbackFileUrl;
  }
}

async function fetchRendererHtml(rendererUrl: string): Promise<string | null> {
  if (typeof globalThis.fetch !== 'function') {
    return null;
  }

  try {
    const response = await globalThis.fetch(rendererUrl);
    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    return html.trim().length > 0 ? html : null;
  } catch {
    return null;
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectBaseHref(html: string, rendererUrl: string): string {
  if (/<base[\s>]/i.test(html)) {
    return html;
  }

  let baseHref: string;
  try {
    baseHref = new URL('.', rendererUrl).toString();
  } catch {
    return html;
  }

  const baseTag = `<base href="${escapeHtmlAttr(baseHref)}">`;
  if (/<head[\s>]/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, (matched) => `${matched}\n  ${baseTag}`);
  }

  if (/<html[\s>]/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, (matched) => `${matched}\n<head>\n  ${baseTag}\n</head>`);
  }

  return `${baseTag}\n${html}`;
}

export class CardService implements ViewerCardService {
  private readonly runtimeGateway: Pick<
    ViewerRuntimeGateway,
    'getCardPlugin' | 'resolvePluginFileUrl' | 'invoke'
  >;

  private readonly parser: CardParser;

  private readonly resourceResolver: ResourceResolver;

  private readonly fetcher: RendererFetcher;

  private readonly runtimeProtocolHost: CardRuntimeProtocolHost;

  private readonly hostRendererTasks = new Map<string, Promise<void>>();

  private readonly hostRegisteredCardTypes = new Set<string>();

  private readonly hostCardPlugins = new Map<string, ChipsCardPluginEntry>();

  private currentMount: CardMountResult | null = null;

  public constructor(
    runtimeGateway: Pick<ViewerRuntimeGateway, 'getCardPlugin' | 'resolvePluginFileUrl' | 'invoke'> = getViewerRuntimeGateway(),
  ) {
    this.runtimeGateway = runtimeGateway;
    this.parser = new CardParser({ keepRawFiles: true });
    this.resourceResolver = new ResourceResolver();
    this.fetcher = new RendererFetcher({ enableCache: true });
    this.runtimeProtocolHost = new CardRuntimeProtocolHost({
      invokeBridge: (namespace: string, action: string, params?: unknown) =>
        this.runtimeGateway.invoke(namespace, action, params),
    });
  }

  public async parseCardBytes(data: Uint8Array): Promise<ParsedCardData> {
    const result = await this.parser.parse({
      type: 'data',
      data,
    });

    if (!result.success || !result.data) {
      throw new Error(result.error ?? 'Card parse failed');
    }

    return result.data;
  }

  public async renderParsedCard(
    cardData: ParsedCardData,
    container: HTMLElement,
    options?: CardRenderOptions,
  ): Promise<CardMountResult> {
    this.destroyCurrentCard();
    this.resourceResolver.cleanup();

    const resolved = await this.resourceResolver.resolve(cardData);
    const resolvedCardData = resolved.cardData;
    const cardTypes = resolvedCardData.baseCards.map((baseCard) => baseCard.type);

    await this.registerHostRenderers(cardTypes);

    const renderers = await this.fetcher.fetchRenderers(cardTypes);

    const manager = new CardRenderManager({
      isolationMode: options?.isolationMode ?? 'iframe',
      cardGap: options?.cardGap ?? 0,
      containerPadding: options?.containerPadding ?? 0,
    });

    const mountResult = manager.render(resolvedCardData, renderers, container);

    if (mountResult.success) {
      this.currentMount = mountResult;
      this.attachRuntimeProtocolSessions(resolvedCardData, mountResult);
    }

    return mountResult;
  }

  public registerRenderer(cardType: string, code: RendererCode): void {
    this.fetcher.registerRenderer(cardType, code);
  }

  public broadcastThemeChange(css: string, tokens: Record<string, string>, themeId?: string): void {
    this.runtimeProtocolHost.broadcastThemeChange(css, tokens, themeId);
  }

  public broadcastLanguageChange(locale: string, vocabulary?: Record<string, string>, vocabularyVersion?: string): void {
    this.runtimeProtocolHost.broadcastLanguageChange(locale, vocabulary, vocabularyVersion);
  }

  public destroyCurrentCard(): void {
    this.runtimeProtocolHost.detachAll();

    if (this.currentMount?.destroy) {
      this.currentMount.destroy();
      this.currentMount = null;
    }

    this.resourceResolver.cleanup();
  }

  public destroy(): void {
    this.destroyCurrentCard();
    this.runtimeProtocolHost.destroy();
    this.fetcher.clearCache();
    this.hostRendererTasks.clear();
    this.hostRegisteredCardTypes.clear();
    this.hostCardPlugins.clear();
  }

  private async registerHostRenderers(cardTypes: string[]): Promise<void> {
    const pendingCardTypes = [...new Set(cardTypes)].filter(
      (cardType) => !this.hostRegisteredCardTypes.has(cardType),
    );

    if (pendingCardTypes.length === 0) {
      return;
    }

    await Promise.all(pendingCardTypes.map((cardType) => this.registerHostRenderer(cardType)));
  }

  private async registerHostRenderer(cardType: string): Promise<void> {
    const existingTask = this.hostRendererTasks.get(cardType);
    if (existingTask) {
      await existingTask;
      return;
    }

    const task = this.loadHostRenderer(cardType).finally(() => {
      this.hostRendererTasks.delete(cardType);
    });
    this.hostRendererTasks.set(cardType, task);
    await task;
  }

  private async loadHostRenderer(cardType: string): Promise<void> {
    let pluginEntry: ChipsCardPluginEntry | null;
    try {
      pluginEntry = await this.runtimeGateway.getCardPlugin(cardType);
    } catch {
      return;
    }

    if (!pluginEntry) {
      return;
    }
    this.hostCardPlugins.set(cardType, pluginEntry);

    const rendererUrl = await resolveRendererUrl(this.runtimeGateway, pluginEntry);
    if (!rendererUrl) {
      return;
    }

    const rendererHtml = await fetchRendererHtml(rendererUrl);
    if (!rendererHtml) {
      return;
    }

    this.fetcher.registerRenderer(cardType, {
      html: injectBaseHref(rendererHtml, rendererUrl),
      css: '',
    });
    this.hostRegisteredCardTypes.add(cardType);
  }

  private attachRuntimeProtocolSessions(cardData: ParsedCardData, mountResult: CardMountResult): void {
    const mountedCards = mountResult.mountedCards ?? [];
    if (mountedCards.length === 0) {
      this.runtimeProtocolHost.detachAll();
      return;
    }

    const baseCardMap = new Map(cardData.baseCards.map((baseCard) => [baseCard.id, baseCard]));
    const sessions: CardRuntimeProtocolSessionInput[] = [];

    for (const mountedCard of mountedCards) {
      if (!mountedCard.iframe) {
        continue;
      }

      const baseCard = baseCardMap.get(mountedCard.id);
      if (!baseCard) {
        continue;
      }

      const pluginEntry = this.hostCardPlugins.get(baseCard.type);
      sessions.push({
        iframe: mountedCard.iframe,
        cardId: cardData.metadata?.id ?? '',
        baseCardId: baseCard.id,
        baseCardType: baseCard.type,
        config: baseCard.config,
        pluginId: pluginEntry?.pluginId ?? `chips-runtime.${baseCard.type}`,
      });
    }

    this.runtimeProtocolHost.attachSessions(sessions);
  }
}

let singleton: CardService | null = null;

export function getCardService(): CardService {
  if (!singleton) {
    singleton = new CardService();
  }

  return singleton;
}
