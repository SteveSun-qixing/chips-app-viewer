import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createViewerRuntimeGateway } from '@/services/viewer-runtime-gateway';
import type { ChipsBridgeAPI } from '@/types/bridge';

function installBridgeMock(): ChipsBridgeAPI {
  const bridge = {
    invoke: vi.fn(async (namespace: string, action: string) => {
      if (namespace === 'file' && action === 'read') {
        return {
          content: 'AQID',
          encoding: 'base64',
          size: 3,
        };
      }

      return {};
    }) as ChipsBridgeAPI['invoke'],
    on: vi.fn(() => () => undefined),
    once: vi.fn(() => () => undefined),
    emit: vi.fn(),
    dialog: {
      showOpenDialog: vi.fn(async () => ['/tmp/open.card']),
      showSaveDialog: vi.fn(),
      showMessageBox: vi.fn(),
    },
    window: {
      close: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      restore: vi.fn(),
      setTitle: vi.fn(),
      setSize: vi.fn(),
      getSize: vi.fn(),
      setPosition: vi.fn(),
      getPosition: vi.fn(),
      isFullScreen: vi.fn(async () => false),
      setFullScreen: vi.fn(),
      setAlwaysOnTop: vi.fn(),
      openPlugin: vi.fn(),
      getInfo: vi.fn(),
    },
    plugin: {
      getSelf: vi.fn(async () => ({
        id: 'chips-official.viewer',
        version: '1.0.0',
        type: 'app',
        installPath: '/tmp/chips-official.viewer',
      })),
      list: vi.fn(async () => []),
      get: vi.fn(),
      getCardPlugin: vi.fn(async () => null),
      getCardRuntimeContext: vi.fn(),
      getLayoutPlugin: vi.fn(),
      resolveFileUrl: vi.fn(async () => 'file:///tmp/renderer.html'),
    },
    clipboard: {
      readText: vi.fn(),
      writeText: vi.fn(),
      readHTML: vi.fn(),
      writeHTML: vi.fn(),
      readImage: vi.fn(),
      writeImage: vi.fn(),
      clear: vi.fn(),
    },
    shell: {
      openPath: vi.fn(),
      showItemInFolder: vi.fn(),
      openExternal: vi.fn(),
      beep: vi.fn(),
    },
  } as ChipsBridgeAPI;

  Object.assign(window, { chips: bridge });

  return bridge;
}

describe('viewer runtime bridge baseline', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('routes viewer capability calls through runtime gateway', async () => {
    const bridge = installBridgeMock();
    const gateway = createViewerRuntimeGateway();

    const bytes = await gateway.readFileAsBytes('/tmp/demo.card');
    const selectedPath = await gateway.showOpenFileDialog();
    await gateway.setWindowTitle('Demo Viewer');
    await gateway.toggleFullScreen();
    await gateway.warmupPluginContext();

    expect([...bytes]).toEqual([1, 2, 3]);
    expect(selectedPath).toBe('/tmp/open.card');

    expect(bridge.invoke).toHaveBeenCalledWith('file', 'read', {
      path: '/tmp/demo.card',
      encoding: 'base64',
      mode: 'buffer',
    });
    expect(bridge.dialog.showOpenDialog).toHaveBeenCalledTimes(1);
    expect(bridge.window.setTitle).toHaveBeenCalledWith('Demo Viewer');
    expect(bridge.window.setFullScreen).toHaveBeenCalledWith(true);

    expect(bridge.plugin.getSelf).toHaveBeenCalledTimes(1);
    expect(bridge.plugin.list).toHaveBeenCalledWith({ type: 'app' });
    expect(bridge.plugin.list).toHaveBeenCalledWith({ type: 'card' });
  });

  it('keeps theme/language subscriptions on dot event naming', () => {
    const bridge = installBridgeMock();
    const gateway = createViewerRuntimeGateway();

    const removeTheme = gateway.onThemeChanged(() => undefined);
    const removeLanguage = gateway.onLanguageChanged(() => undefined);

    const eventCalls = vi.mocked(bridge.on).mock.calls.map(([eventName]) => String(eventName));

    expect(eventCalls).toContain('theme.changed');
    expect(eventCalls).toContain('language.changed');
    expect(eventCalls).not.toContain('theme:changed');
    expect(eventCalls).not.toContain('language:changed');

    removeTheme();
    removeLanguage();
  });
});
