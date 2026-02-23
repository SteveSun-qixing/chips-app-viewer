interface CardRuntimeMessage<TPayload = unknown> {
  protocol: 'chips-card-runtime';
  version: '1.0.0';
  messageId: string;
  type: string;
  timestamp: string;
  payload: TPayload;
}

interface CardRuntimeReadyPayload {
  mode?: 'renderer' | 'editor';
  protocolVersion?: string;
}

interface CardRuntimeBridgeRequestPayload {
  requestId: string;
  namespace: string;
  action: string;
  params?: unknown;
}

interface CardRuntimeResourceRequestPayload {
  requestId: string;
  resourceId: string;
  type?: 'image' | 'video' | 'audio' | 'file' | 'other';
}

interface CardRuntimeResizePayload {
  width?: number;
  height?: number;
  natural?: boolean;
}

interface CardRuntimeBridgeErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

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
}

const CARD_RUNTIME_PROTOCOL = 'chips-card-runtime';
const CARD_RUNTIME_VERSION = '1.0.0';
const DEFAULT_PLUGIN_VERSION = '1.0.0';
const DEFAULT_HOST_VERSION = '1.0.0';
const DEFAULT_THEME_ID = 'chips-official.default-theme';
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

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

function toBridgeError(error: unknown): CardRuntimeBridgeErrorPayload {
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

function isRuntimeMessage(value: unknown): value is CardRuntimeMessage {
  if (!isRecord(value)) {
    return false;
  }

  return (
    value.protocol === CARD_RUNTIME_PROTOCOL &&
    value.version === CARD_RUNTIME_VERSION &&
    typeof value.messageId === 'string' &&
    typeof value.type === 'string' &&
    typeof value.timestamp === 'string' &&
    'payload' in value
  );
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
    params: value.params,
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

function generateRuntimeMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createRuntimeMessage<TPayload>(type: string, payload: TPayload): CardRuntimeMessage<TPayload> {
  return {
    protocol: CARD_RUNTIME_PROTOCOL,
    version: CARD_RUNTIME_VERSION,
    messageId: generateRuntimeMessageId(),
    type,
    timestamp: new Date().toISOString(),
    payload,
  };
}

function toTargetOrigin(origin: string | null): string {
  if (!origin || origin === 'null') {
    return '*';
  }

  return origin;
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
      (async (namespace: string, action: string, params?: unknown): Promise<unknown> => {
        if (typeof window === 'undefined' || !window.chips || typeof window.chips.invoke !== 'function') {
          throw { code: 'BRIDGE_UNAVAILABLE', message: 'window.chips.invoke is unavailable' };
        }

        return window.chips.invoke(namespace, action, params);
      });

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
    if (!isRuntimeMessage(event.data)) {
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
        this.handleReady(event.origin, session, message.payload);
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

  private handleReady(origin: string, session: CardRuntimeProtocolSession, payload: unknown): void {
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

    this.postMessage(
      session,
      'init',
      {
        config: session.config,
        themeId: session.themeId ?? DEFAULT_THEME_ID,
        themeVariables: {},
        locale: this.localeProvider(),
        resourceMap: session.resourceMap,
        pluginId: session.pluginId,
        pluginVersion: session.pluginVersion ?? DEFAULT_PLUGIN_VERSION,
        mode: 'renderer' as const,
        readonly: true,
        hostVersion: DEFAULT_HOST_VERSION,
      },
    );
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

  private postMessage<TPayload>(
    session: CardRuntimeProtocolSession,
    type: string,
    payload: TPayload,
  ): void {
    session.sourceWindow.postMessage(
      createRuntimeMessage(type, payload),
      toTargetOrigin(session.origin),
    );
  }
}
