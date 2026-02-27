import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CardRuntimeProtocolHost,
  type CardRuntimeProtocolSessionInput,
} from '@/services/card-runtime-protocol-host';

type MockPostMessage = ReturnType<typeof vi.fn>;

interface RuntimeIframeMock {
  iframe: HTMLIFrameElement;
  sourceWindow: Window & { postMessage: MockPostMessage };
  postMessage: MockPostMessage;
}

function createRuntimeIframeMock(): RuntimeIframeMock {
  const postMessage = vi.fn();
  const sourceWindow = {
    postMessage,
  } as unknown as Window & { postMessage: MockPostMessage };

  const iframe = {
    contentWindow: sourceWindow,
    style: {} as CSSStyleDeclaration,
  } as unknown as HTMLIFrameElement;

  return {
    iframe,
    sourceWindow,
    postMessage,
  };
}

function createRuntimeMessage<TPayload>(type: string, payload: TPayload): Record<string, unknown> {
  return {
    protocol: 'chips-card-runtime',
    version: '1.0.0',
    messageId: `msg-${Math.random().toString(16).slice(2)}`,
    type,
    timestamp: new Date().toISOString(),
    payload,
  };
}

function dispatchRuntimeMessage(
  sourceWindow: Window,
  type: string,
  payload: unknown,
  origin = 'null',
): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: createRuntimeMessage(type, payload),
      origin,
      source: sourceWindow as unknown as MessageEventSource,
    }),
  );
}

function createSessionInput(iframe: HTMLIFrameElement, config?: Record<string, unknown>): CardRuntimeProtocolSessionInput {
  return {
    iframe,
    cardId: 'card-001',
    baseCardId: 'base-001',
    baseCardType: 'ImageCard',
    config: config ?? { image_file: 'blob:preview-image' },
    pluginId: 'chips-official.image-card',
    pluginVersion: '2.1.0',
    themeId: 'chips-theme.default',
  };
}

async function flushRuntimeTasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('CardRuntimeProtocolHost', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends init envelope after iframe ready', async () => {
    const runtime = createRuntimeIframeMock();
    const invokeBridge = vi.fn(async (namespace: string, action: string) => {
      if (namespace === 'theme' && action === 'getCurrent') {
        return { themeId: 'chips-official.default-theme' };
      }
      if (namespace === 'theme' && action === 'resolve') {
        return {
          resolvedThemeId: 'chips-official.default-theme',
          mergedTokens: {
            '--chips-sys-color-brand': '#3b82f6',
          },
        };
      }
      if (namespace === 'theme' && action === 'getAllCss') {
        return {
          css: {
            tokens: ':root { --chips-sys-color-brand: #3b82f6; }',
            components: '.chips-button { color: var(--chips-sys-color-brand); }',
          },
        };
      }
      if (namespace === 'i18n' && action === 'getCurrent') {
        return { locale: 'en-US' };
      }

      return undefined;
    });
    const host = new CardRuntimeProtocolHost({
      localeProvider: () => 'en-US',
      invokeBridge,
    });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', {
      mode: 'renderer',
      protocolVersion: '1.0.0',
    });
    await flushRuntimeTasks();

    expect(runtime.postMessage).toHaveBeenCalledTimes(1);
    const [message, targetOrigin] = runtime.postMessage.mock.calls[0] as [Record<string, unknown>, string];
    expect(message.type).toBe('init');
    expect(message.protocol).toBe('chips-card-runtime');
    expect(targetOrigin).toBe('*');

    const payload = message.payload as Record<string, unknown>;
    const bridge = payload.bridge as Record<string, unknown>;
    expect(bridge.pluginId).toBe('chips-official.image-card');
    expect(typeof bridge.sessionNonce).toBe('string');
    expect(payload.pluginVersion).toBe('2.1.0');
    expect(payload.locale).toBe('en-US');
    expect(payload.mode).toBe('renderer');
    expect(payload.theme).toEqual({
      css: ':root { --chips-sys-color-brand: #3b82f6; }\n.chips-button { color: var(--chips-sys-color-brand); }',
      tokens: {
        '--chips-sys-color-brand': '#3b82f6',
      },
    });
    expect(payload.themeId).toBe('chips-official.default-theme');

    host.destroy();
  });

  it('ignores runtime messages when origin does not match trusted origin', async () => {
    const invokeBridge = vi.fn(async () => ({ ok: true }));
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' }, 'https://trusted.local');
    await flushRuntimeTasks();
    runtime.postMessage.mockClear();
    invokeBridge.mockClear();

    dispatchRuntimeMessage(
      runtime.sourceWindow,
      'bridge-request',
      {
        requestId: 'req-001',
        namespace: 'file',
        action: 'read',
      },
      'https://unexpected.local',
    );
    await flushRuntimeTasks();

    expect(invokeBridge).not.toHaveBeenCalled();
    expect(runtime.postMessage).not.toHaveBeenCalled();

    host.destroy();
  });

  it('proxies bridge-request and returns bridge-response success', async () => {
    const invokeBridge = vi.fn(async () => ({ ok: true }));
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    await flushRuntimeTasks();
    runtime.postMessage.mockClear();
    invokeBridge.mockClear();

    dispatchRuntimeMessage(runtime.sourceWindow, 'bridge-request', {
      requestId: 'req-bridge-001',
      namespace: 'resource',
      action: 'fetch',
      params: { uri: 'chips://card/card-001/image.png' },
    });
    await flushRuntimeTasks();

    expect(invokeBridge).toHaveBeenCalledWith('resource', 'fetch', {
      uri: 'chips://card/card-001/image.png',
    });
    expect(runtime.postMessage).toHaveBeenCalledTimes(1);
    const [message] = runtime.postMessage.mock.calls[0] as [Record<string, unknown>];
    expect(message.type).toBe('bridge-response');
    const payload = message.payload as Record<string, unknown>;
    expect(payload.requestId).toBe('req-bridge-001');
    expect(payload.success).toBe(true);
    expect(payload.data).toEqual({ ok: true });

    host.destroy();
  });

  it('returns standardized bridge-response when invoke fails', async () => {
    const invokeBridge = vi.fn(async () => {
      throw { code: 'PERMISSION_DENIED', message: 'Denied access' };
    });
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    await flushRuntimeTasks();
    runtime.postMessage.mockClear();

    dispatchRuntimeMessage(runtime.sourceWindow, 'bridge-request', {
      requestId: 'req-bridge-002',
      namespace: 'file',
      action: 'write',
    });
    await flushRuntimeTasks();

    expect(runtime.postMessage).toHaveBeenCalledTimes(1);
    const [message] = runtime.postMessage.mock.calls[0] as [Record<string, unknown>];
    expect(message.type).toBe('bridge-response');
    const payload = message.payload as Record<string, unknown>;
    expect(payload.success).toBe(false);
    expect(payload.error).toEqual({
      code: 'PERMISSION_DENIED',
      message: 'Denied access',
    });

    host.destroy();
  });

  it('applies resize payload to iframe height', async () => {
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge: vi.fn(async () => undefined) });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    await flushRuntimeTasks();
    dispatchRuntimeMessage(runtime.sourceWindow, 'resize', {
      width: 480,
      height: 296.6,
      natural: true,
    });

    expect(runtime.iframe.style.height).toBe('297px');

    host.destroy();
  });

  it('resolves resource-request from init resourceMap first', async () => {
    const invokeBridge = vi.fn(async () => ({ ok: true }));
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge });

    host.attachSessions([
      createSessionInput(runtime.iframe, {
        image_file: 'blob:init-resource',
      }),
    ]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    await flushRuntimeTasks();
    runtime.postMessage.mockClear();
    invokeBridge.mockClear();

    dispatchRuntimeMessage(runtime.sourceWindow, 'resource-request', {
      requestId: 'req-resource-001',
      resourceId: 'blob:init-resource',
    });
    await flushRuntimeTasks();

    expect(invokeBridge).not.toHaveBeenCalled();
    expect(runtime.postMessage).toHaveBeenCalledTimes(1);
    const [message] = runtime.postMessage.mock.calls[0] as [Record<string, unknown>];
    expect(message.type).toBe('resource-response');
    const payload = message.payload as Record<string, unknown>;
    expect(payload.success).toBe(true);
    expect(payload.url).toBe('blob:init-resource');

    host.destroy();
  });

  it('fetches resource via bridge when resourceMap misses entry', async () => {
    const base64Payload = Buffer.from('hello-runtime').toString('base64');
    const invokeBridge = vi.fn(async () => ({
      data: base64Payload,
      mimeType: 'text/plain',
    }));
    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }
    const createObjectUrlMock = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fetched-runtime');

    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge });

    host.attachSessions([createSessionInput(runtime.iframe, {})]);
    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    await flushRuntimeTasks();
    runtime.postMessage.mockClear();
    invokeBridge.mockClear();

    dispatchRuntimeMessage(runtime.sourceWindow, 'resource-request', {
      requestId: 'req-resource-002',
      resourceId: 'assets/image.png',
      type: 'image',
    });
    await flushRuntimeTasks();

    expect(invokeBridge).toHaveBeenCalledWith('resource', 'fetch', {
      identifier: 'chips://card/card-001/assets/image.png',
      responseType: 'base64',
      useCache: true,
    });
    expect(createObjectUrlMock).toHaveBeenCalledTimes(1);
    const [message] = runtime.postMessage.mock.calls[0] as [Record<string, unknown>];
    const payload = message.payload as Record<string, unknown>;
    expect(payload.success).toBe(true);
    expect(payload.url).toBe('blob:fetched-runtime');

    host.destroy();
  });

  it('stops processing runtime messages after destroy', () => {
    const runtime = createRuntimeIframeMock();
    const host = new CardRuntimeProtocolHost({ invokeBridge: vi.fn(async () => undefined) });

    host.attachSessions([createSessionInput(runtime.iframe)]);
    host.destroy();

    dispatchRuntimeMessage(runtime.sourceWindow, 'ready', { mode: 'renderer' });
    expect(runtime.postMessage).not.toHaveBeenCalled();
  });
});
