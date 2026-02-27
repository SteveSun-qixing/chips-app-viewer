import {
  createCardRuntimeMessage,
  createCardRuntimeNonce,
  isCardRuntimeMessage,
  toCardRuntimeTargetOrigin,
  type CardRuntimeBridgeError,
  type CardRuntimeBridgeRequestPayload,
  type CardRuntimeInitPayload,
  type CardRuntimeReadyPayload,
  type CardRuntimeResizePayload,
  type CardRuntimeResourceRequestPayload,
} from '@chips/sdk/card-runtime';
import { RuntimeClient } from '@chips/sdk';
import {
  getCurrentViewerLocale,
  getViewerThemeRuntimeSnapshot,
  type ViewerThemeRuntimeInvoke,
} from '@/services/viewer-theme-runtime';

interface CardRuntimeResourceFetchResponse {
  data: string;
  mimeType?: string;
}

export interface CardRuntimeProtocolSessionInput {
  iframe: HTMLIFrameElement;
  cardId: string;
  baseCardId: string;
  baseCardType: string;
  config: Record<string, unknown>;
  pluginId: string;
  pluginVersion?: string;
  themeId?: string;
}

interface CardRuntimeProtocolHostOptions {
  invokeBridge?: (
    namespace: string,
    action: string,
    params?: unknown,
  ) => Promise<unknown>;
  localeProvider?: () => string;
}

interface CardRuntimeProtocolSession extends CardRuntimeProtocolSessionInput {
  sourceWindow: Window;
  resourceMap: Record<string, string>;
  origin: string | null;
  initialized: boolean;
  sessionNonce: string;
}
const DEFAULT_PLUGIN_VERSION = '1.0.0';
const DEFAULT_HOST_VERSION = '1.0.0';
const DEFAULT_THEME_ID = 'chips-official.default-theme';
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/;
let fallbackRuntimeClient: RuntimeClient | null = null;

function getFallbackRuntimeClient(): RuntimeClient {
  if (!fallbackRuntimeClient) {
    fallbackRuntimeClient = new RuntimeClient();
  }

  return fallbackRuntimeClient;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isExternalUrl(value: string): boolean {
  return URL_SCHEME_PATTERN.test(value);
}

function toBase64Bytes(content: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(content);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  const bufferCtor = (globalThis as { Buffer?: { from(data: string, encoding: string): Uint8Array } }).Buffer;
  if (bufferCtor) {
    return Uint8Array.from(bufferCtor.from(content, 'base64'));
  }

  throw new Error('Base64 decode is not supported in current runtime');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const start = bytes.byteOffset;
  const end = start + bytes.byteLength;
  return bytes.buffer.slice(start, end) as ArrayBuffer;
}

function toBridgeError(error: unknown): CardRuntimeBridgeError {
  if (error instanceof Error) {
    return {
      code: 'BRIDGE_INVOKE_FAILED',
      message: error.message,
    };
  }

  if (isRecord(error)) {
    const code = typeof error.code === 'string' ? error.code : 'BRIDGE_INVOKE_FAILED';
    const message = typeof error.message === 'string' ? error.message : 'Bridge invoke failed';
    const details = error.details;

    return details === undefined ? { code, message } : { code, message, details };
  }

  return {
    code: 'BRIDGE_INVOKE_FAILED',
    message: String(error),
  };
}

function parseBridgeRequestPayload(value: unknown): CardRuntimeBridgeRequestPayload | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.requestId !== 'string' ||
    typeof value.namespace !== 'string' ||
    typeof value.action !== 'string'
  ) {
    return null;
  }

  return {
    requestId: value.requestId,
    namespace: value.namespace,
    action: value.action,
    params: isRecord(value.params) ? value.params : undefined,
  };
}

function parseResourceRequestPayload(value: unknown): CardRuntimeResourceRequestPayload | null {
  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.requestId !== 'string' || typeof value.resourceId !== 'string') {
    return null;
  }

  const normalizedType = value.type;
  return {
    requestId: value.requestId,
    resourceId: value.resourceId,
    type:
      normalizedType === 'image' ||
      normalizedType === 'video' ||
      normalizedType === 'audio' ||
      normalizedType === 'file' ||
      normalizedType === 'other'
        ? normalizedType
        : undefined,
  };
}

function collectResourceMap(config: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};

  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      if (isExternalUrl(value)) {
        result[value] = value;
      }
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => visit(item));
      return;
    }

    if (!isRecord(value)) {
      return;
    }

    Object.values(value).forEach((item) => visit(item));
  };

  visit(config);
  return result;
}

export class CardRuntimeProtocolHost {
  private readonly sessionsByWindow = new Map<Window, CardRuntimeProtocolSession>();

  private readonly createdBlobUrls = new Set<string>();

  private readonly invokeBridge: (
    namespace: string,
    action: string,
    params?: unknown,
  ) => Promise<unknown>;

  private readonly localeProvider: () => string;

  private readonly handleMessageBound: (event: MessageEvent) => void;

  public constructor(options?: CardRuntimeProtocolHostOptions) {
    this.invokeBridge =
      options?.invokeBridge ??
      (async (namespace: string, action: string, params?: unknown): Promise<unknown> =>
        getFallbackRuntimeClient().invoke(namespace, action, params));

    this.localeProvider =
      options?.localeProvider ??
      (() => {
        if (typeof navigator === 'undefined' || typeof navigator.language !== 'string') {
          return 'zh-CN';
        }

        const locale = navigator.language.trim();
        return locale.length > 0 ? locale : 'zh-CN';
      });

    this.handleMessageBound = this.handleMessage.bind(this);

    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.handleMessageBound);
    }
  }

  public attachSessions(inputs: CardRuntimeProtocolSessionInput[]): void {
    this.detachAll();

    for (const input of inputs) {
      const sourceWindow = input.iframe.contentWindow;
      if (!sourceWindow) {
        continue;
      }

      this.sessionsByWindow.set(sourceWindow, {
        ...input,
        sourceWindow,
        resourceMap: collectResourceMap(input.config),
        origin: null,
        initialized: false,
        sessionNonce: createCardRuntimeNonce(),
      });
    }
  }

  public detachAll(): void {
    this.sessionsByWindow.clear();

    if (typeof URL.revokeObjectURL === 'function') {
      for (const blobUrl of this.createdBlobUrls) {
        URL.revokeObjectURL(blobUrl);
      }
    }
    this.createdBlobUrls.clear();
  }

  public destroy(): void {
    this.detachAll();

    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.handleMessageBound);
    }
  }

  private handleMessage(event: MessageEvent): void {
    if (!isCardRuntimeMessage(event.data)) {
      return;
    }

    const sourceWindow = event.source as Window | null;
    if (!sourceWindow) {
      return;
    }

    const session = this.sessionsByWindow.get(sourceWindow);
    if (!session) {
      return;
    }

    if (session.origin && event.origin !== session.origin) {
      return;
    }

    const message = event.data;
    switch (message.type) {
      case 'ready':
        void this.handleReady(event.origin, session, message.payload);
        return;
      case 'bridge-request':
        void this.handleBridgeRequest(session, message.payload);
        return;
      case 'resource-request':
        void this.handleResourceRequest(session, message.payload);
        return;
      case 'resize':
        this.handleResize(session, message.payload);
        return;
      default:
        return;
    }
  }

  private async handleReady(origin: string, session: CardRuntimeProtocolSession, payload: unknown): Promise<void> {
    if (!isRecord(payload)) {
      return;
    }

    const readyPayload = payload as CardRuntimeReadyPayload;
    if (readyPayload.mode && readyPayload.mode !== 'renderer') {
      return;
    }

    if (!session.origin) {
      session.origin = origin;
    }

    session.initialized = true;

    let themeCss = '';
    let themeTokens: Record<string, string> = {};
    let themeId = session.themeId ?? DEFAULT_THEME_ID;
    let locale = this.localeProvider();
    const runtimeInvoke: ViewerThemeRuntimeInvoke = async <T = unknown>(
      namespace: string,
      action: string,
      params?: unknown,
    ): Promise<T> => this.invokeBridge(namespace, action, params) as Promise<T>;

    try {
      const themeSnapshot = await getViewerThemeRuntimeSnapshot(runtimeInvoke);
      themeCss = themeSnapshot.css;
      themeTokens = themeSnapshot.tokens;
      themeId = themeSnapshot.themeId;
    } catch {
      // fallback to defaults — do not block init
    }

    try {
      locale = await getCurrentViewerLocale(runtimeInvoke);
    } catch {
      // fallback to locale provider
    }

    const initPayload: CardRuntimeInitPayload = {
      config: session.config,
      bridge: {
        pluginId: session.pluginId,
        sessionNonce: session.sessionNonce,
        ...(session.origin && session.origin !== 'null' ? { trustedOrigin: session.origin } : {}),
      },
      theme: {
        css: themeCss,
        tokens: themeTokens,
      },
      resources: {
        cardId: session.cardId,
        baseCardId: session.baseCardId,
        baseCardType: session.baseCardType,
      },
      locale,
      vocabularyVersion: 'runtime-default',
      vocabulary: {},
      i18n: {
        locale,
        version: 'runtime-default',
        payload: {
          mode: 'full',
          vocabulary: {},
        },
      },
      pluginVersion: session.pluginVersion ?? DEFAULT_PLUGIN_VERSION,
      hostVersion: DEFAULT_HOST_VERSION,
      themeId,
      resourceMap: session.resourceMap,
      mode: 'renderer',
      readonly: true,
    };

    this.postMessage(session, 'init', initPayload);
  }

  private async handleBridgeRequest(
    session: CardRuntimeProtocolSession,
    payload: unknown,
  ): Promise<void> {
    if (!session.initialized) {
      return;
    }

    const request = parseBridgeRequestPayload(payload);
    if (!request) {
      return;
    }

    const startAt = Date.now();
    try {
      const data = await this.invokeBridge(request.namespace, request.action, request.params);
      this.postMessage(session, 'bridge-response', {
        requestId: request.requestId,
        success: true,
        data,
        durationMs: Date.now() - startAt,
      });
    } catch (error) {
      this.postMessage(session, 'bridge-response', {
        requestId: request.requestId,
        success: false,
        error: toBridgeError(error),
        durationMs: Date.now() - startAt,
      });
    }
  }

  private async handleResourceRequest(
    session: CardRuntimeProtocolSession,
    payload: unknown,
  ): Promise<void> {
    if (!session.initialized) {
      return;
    }

    const request = parseResourceRequestPayload(payload);
    if (!request) {
      return;
    }

    const mapped = session.resourceMap[request.resourceId];
    if (mapped) {
      this.postMessage(session, 'resource-response', {
        requestId: request.requestId,
        success: true,
        url: mapped,
      });
      return;
    }

    const fetched = await this.fetchResourceUrl(request.resourceId, session.cardId);
    if (fetched) {
      session.resourceMap[request.resourceId] = fetched.url;
      this.postMessage(session, 'resource-response', {
        requestId: request.requestId,
        success: true,
        url: fetched.url,
        mimeType: fetched.mimeType,
      });
      return;
    }

    this.postMessage(session, 'resource-response', {
      requestId: request.requestId,
      success: false,
      error: {
        code: 'RESOURCE_NOT_FOUND',
        message: `Resource is unavailable: ${request.resourceId}`,
      },
    });
  }

  private handleResize(session: CardRuntimeProtocolSession, payload: unknown): void {
    if (!session.initialized || !isRecord(payload)) {
      return;
    }

    const resize = payload as CardRuntimeResizePayload;
    if (typeof resize.height === 'number' && Number.isFinite(resize.height) && resize.height > 0) {
      session.iframe.style.height = `${Math.round(resize.height)}px`;
    }
  }

  private async fetchResourceUrl(
    resourceId: string,
    cardId: string,
  ): Promise<{ url: string; mimeType?: string } | null> {
    if (isExternalUrl(resourceId)) {
      return {
        url: resourceId,
      };
    }

    const candidates = this.buildResourceCandidates(resourceId, cardId);
    for (const identifier of candidates) {
      try {
        const response = await this.invokeBridge('resource', 'fetch', {
          identifier,
          responseType: 'base64',
          useCache: true,
        });

        if (!isRecord(response)) {
          continue;
        }

        const typed = response as Partial<CardRuntimeResourceFetchResponse>;
        if (typeof typed.data !== 'string' || typed.data.length === 0) {
          continue;
        }

        const bytes = toBase64Bytes(typed.data);
        if (bytes.byteLength === 0) {
          continue;
        }

        const mimeType = typeof typed.mimeType === 'string' && typed.mimeType.length > 0
          ? typed.mimeType
          : 'application/octet-stream';
        let blobUrl: string;
        if (typeof URL.createObjectURL === 'function') {
          const blob = new Blob([toArrayBuffer(bytes)], { type: mimeType });
          blobUrl = URL.createObjectURL(blob);
          this.createdBlobUrls.add(blobUrl);
        } else {
          blobUrl = `data:${mimeType};base64,${typed.data}`;
        }

        return {
          url: blobUrl,
          mimeType,
        };
      } catch {
        continue;
      }
    }

    return null;
  }

  private buildResourceCandidates(resourceId: string, cardId: string): string[] {
    const normalized = resourceId.replace(/\\/g, '/').replace(/^\.?\//, '');
    const candidates = new Set<string>();

    if (cardId && normalized.length > 0) {
      candidates.add(`chips://card/${cardId}/${normalized}`);
    }

    candidates.add(resourceId);
    if (normalized !== resourceId) {
      candidates.add(normalized);
    }

    return [...candidates];
  }

  public broadcastThemeChange(css: string, tokens: Record<string, string>, themeId?: string): void {
    for (const session of this.sessionsByWindow.values()) {
      if (!session.initialized) {
        continue;
      }
      this.postMessage(session, 'theme-change', { themeId, theme: { css, tokens } });
    }
  }

  public broadcastLanguageChange(locale: string, vocabulary?: Record<string, string>, vocabularyVersion?: string): void {
    for (const session of this.sessionsByWindow.values()) {
      if (!session.initialized) {
        continue;
      }
      this.postMessage(session, 'language-change', { locale, vocabulary: vocabulary ?? {}, vocabularyVersion });
    }
  }

  private postMessage<TPayload>(
    session: CardRuntimeProtocolSession,
    type: Parameters<typeof createCardRuntimeMessage>[0],
    payload: TPayload,
  ): void {
    session.sourceWindow.postMessage(
      createCardRuntimeMessage(type, payload),
      toCardRuntimeTargetOrigin(session.origin),
    );
  }
}
