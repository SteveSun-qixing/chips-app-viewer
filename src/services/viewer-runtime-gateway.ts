import {
  RuntimeClient,
  decodeBase64ToBytes,
  requireBridge,
  subscribePluginInit,
  useFile,
  useI18nHook,
  usePlugin,
  useThemeHook,
  useWindow,
  type BridgeEventCallback,
  type ChipsBridgeAPI,
  type ChipsCardPluginEntry,
  type ChipsOpenDialogOptions,
  type ChipsPluginListFilter,
  type RuntimeClientTransport,
  type RuntimeInvokeOptions,
  type StandardError,
} from '@chips/sdk';
import {
  getCurrentViewerLocale,
  getViewerThemeRuntimeSnapshot,
  type ViewerThemeRuntimeSnapshot,
} from '@/services/viewer-theme-runtime';

import type { PluginInitPayload } from '@/types/plugin-init';

interface FileReadResponse {
  content?: string;
  encoding?: string;
}

export interface ViewerThemeChangedPayload {
  themeId?: string;
}

export interface ViewerLanguageChangedPayload {
  language?: string;
  locale?: string;
}

export interface ViewerRuntimeGateway {
  invoke: <T = unknown>(
    namespace: string,
    action: string,
    params?: unknown,
    options?: RuntimeInvokeOptions,
  ) => Promise<T>;
  showOpenFileDialog: (options?: { title?: string }) => Promise<string | null>;
  readFileAsBytes: (path: string) => Promise<Uint8Array>;
  setWindowTitle: (title: string) => Promise<void>;
  toggleFullScreen: () => Promise<void>;
  getCardPlugin: (cardType: string) => Promise<ChipsCardPluginEntry | null>;
  resolvePluginFileUrl: (pluginId: string, relativePath: string) => Promise<string>;
  onPluginInit: (handler: (payload: PluginInitPayload) => void) => () => void;
  onThemeChanged: (handler: (payload: ViewerThemeChangedPayload) => void) => () => void;
  onLanguageChanged: (handler: (payload: ViewerLanguageChangedPayload) => void) => () => void;
  getThemeRuntimeSnapshot: () => Promise<ViewerThemeRuntimeSnapshot>;
  getCurrentLocale: () => Promise<string>;
  warmupPluginContext: () => Promise<void>;
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function unsupportedAction(namespace: string, action: string): never {
  throw {
    code: 'RUNTIME_UNSUPPORTED_ACTION',
    message: `Unsupported ${namespace} action: ${action}`,
    details: { namespace, action },
    retryable: false,
  } satisfies StandardError;
}

function resolveBridge(): ChipsBridgeAPI {
  return requireBridge<ChipsBridgeAPI>();
}

function createRuntimeTransport(): RuntimeClientTransport {
  return {
    invoke: async <T = unknown>(namespace: string, action: string, params?: unknown): Promise<T> => {
      const bridge = resolveBridge();
      const payload = toRecord(params);

      if (namespace === 'dialog') {
        if (action === 'open') {
          return (await bridge.dialog.showOpenDialog(payload as ChipsOpenDialogOptions)) as T;
        }
        if (action === 'save') {
          return (await bridge.dialog.showSaveDialog(payload)) as T;
        }
        if (action === 'message') {
          return (await bridge.dialog.showMessageBox(
            payload as unknown as Parameters<typeof bridge.dialog.showMessageBox>[0],
          )) as T;
        }
        return unsupportedAction(namespace, action);
      }

      if (namespace === 'window') {
        switch (action) {
          case 'close':
            return (await bridge.window.close()) as T;
          case 'minimize':
            return (await bridge.window.minimize()) as T;
          case 'maximize':
            return (await bridge.window.maximize()) as T;
          case 'restore':
            return (await bridge.window.restore()) as T;
          case 'setTitle':
            return (await bridge.window.setTitle(String(payload.title ?? ''))) as T;
          case 'setSize':
            return (await bridge.window.setSize(Number(payload.width), Number(payload.height))) as T;
          case 'getSize':
            return (await bridge.window.getSize()) as T;
          case 'setPosition':
            return (await bridge.window.setPosition(Number(payload.x), Number(payload.y))) as T;
          case 'getPosition':
            return (await bridge.window.getPosition()) as T;
          case 'setFullScreen':
            return (await bridge.window.setFullScreen(Boolean(payload.flag))) as T;
          case 'isFullScreen':
            return (await bridge.window.isFullScreen()) as T;
          case 'setAlwaysOnTop':
            return (await bridge.window.setAlwaysOnTop(Boolean(payload.flag))) as T;
          case 'openPlugin':
            return (await bridge.window.openPlugin(String(payload.pluginId ?? ''), payload.launchParams)) as T;
          case 'getInfo':
            return (await bridge.window.getInfo()) as T;
          default:
            return unsupportedAction(namespace, action);
        }
      }

      if (namespace === 'plugin') {
        switch (action) {
          case 'getSelf':
            return (await bridge.plugin.getSelf()) as T;
          case 'list':
            return (await bridge.plugin.list(params as ChipsPluginListFilter | undefined)) as T;
          case 'get':
            return (await bridge.plugin.get(String(payload.pluginId ?? ''))) as T;
          case 'getCardPlugin':
            return (await bridge.plugin.getCardPlugin(String(payload.cardType ?? ''))) as T;
          case 'getCardRuntimeContext':
            return (await bridge.plugin.getCardRuntimeContext(
              String(payload.cardType ?? ''),
              typeof payload.locale === 'string' ? payload.locale : undefined,
            )) as T;
          case 'getLayoutPlugin':
            return (await bridge.plugin.getLayoutPlugin(String(payload.layoutType ?? ''))) as T;
          case 'resolveFileUrl':
            return (await bridge.plugin.resolveFileUrl(
              String(payload.pluginId ?? ''),
              String(payload.relativePath ?? ''),
            )) as T;
          default:
            return unsupportedAction(namespace, action);
        }
      }

      return bridge.invoke<T>(namespace, action, params);
    },
    on: (event: string, callback: BridgeEventCallback) => resolveBridge().on(event, callback),
    once: (event: string, callback: BridgeEventCallback) => {
      const bridge = resolveBridge();
      if (typeof bridge.once === 'function') {
        return bridge.once(event, callback);
      }

      const unsubscribe = bridge.on(event, (payload: unknown) => {
        unsubscribe();
        callback(payload);
      });

      return unsubscribe;
    },
    emit: (event: string, data?: unknown) => {
      const bridge = resolveBridge();
      bridge.emit(event, data);
    },
  };
}

export function createViewerRuntimeGateway(): ViewerRuntimeGateway {
  const runtimeClient = new RuntimeClient({ transport: createRuntimeTransport() });
  const file = useFile({ runtimeClient });
  const windowApi = useWindow({ runtimeClient });
  const plugin = usePlugin({ runtimeClient });
  const theme = useThemeHook({ runtimeClient });
  const i18n = useI18nHook({ runtimeClient });

  const invoke = <T = unknown>(
    namespace: string,
    action: string,
    params?: unknown,
    options?: RuntimeInvokeOptions,
  ): Promise<T> => runtimeClient.invoke<T>(namespace, action, params, options);

  return {
    invoke,
    async showOpenFileDialog(options?: { title?: string }): Promise<string | null> {
      const title = options?.title?.trim();
      const selected = await invoke<string[] | null>('dialog', 'open', {
        ...(title ? { title } : {}),
        filters: [
          { name: 'Chips Files', extensions: ['card', 'box'] },
          { name: 'Card Files', extensions: ['card'] },
          { name: 'Box Files', extensions: ['box'] },
        ],
        multiSelections: false,
      });

      return selected?.[0] ?? null;
    },
    async readFileAsBytes(path: string): Promise<Uint8Array> {
      const response = await file.read<FileReadResponse>({
        path,
        encoding: 'base64',
        mode: 'buffer',
      });

      if (typeof response.content !== 'string' || response.content.length === 0) {
        throw {
          code: 'RUNTIME_INVALID_RESPONSE',
          message: 'file.read must return base64 content',
          retryable: false,
        } satisfies StandardError;
      }

      return decodeBase64ToBytes(response.content);
    },
    setWindowTitle: (title: string) => windowApi.setTitle(title),
    async toggleFullScreen(): Promise<void> {
      const isFullScreen = await windowApi.isFullScreen();
      await windowApi.setFullScreen(!isFullScreen);
    },
    getCardPlugin: (cardType: string) => plugin.getCardPlugin(cardType),
    resolvePluginFileUrl: (pluginId: string, relativePath: string) =>
      plugin.resolveFileUrl(pluginId, relativePath),
    onPluginInit: (handler: (payload: PluginInitPayload) => void) => subscribePluginInit(handler),
    onThemeChanged: (handler: (payload: ViewerThemeChangedPayload) => void) => theme.onChanged(handler),
    onLanguageChanged: (handler: (payload: ViewerLanguageChangedPayload) => void) => i18n.onChanged(handler),
    getThemeRuntimeSnapshot: () => getViewerThemeRuntimeSnapshot(invoke),
    getCurrentLocale: () => getCurrentViewerLocale(invoke),
    async warmupPluginContext(): Promise<void> {
      try {
        await Promise.allSettled([
          plugin.getSelf(),
          plugin.list({ type: 'app' }),
          plugin.list({ type: 'card' }),
        ]);
      } catch (error) {
        console.warn('[Viewer] Plugin context warmup failed:', toErrorMessage(error));
      }
    },
  };
}

let singleton: ViewerRuntimeGateway | null = null;

export function getViewerRuntimeGateway(): ViewerRuntimeGateway {
  if (!singleton) {
    singleton = createViewerRuntimeGateway();
  }

  return singleton;
}
