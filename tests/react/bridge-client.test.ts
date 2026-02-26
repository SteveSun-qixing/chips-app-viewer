import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createViewerRuntimeGateway } from '@/services/viewer-runtime-gateway';
import type { ChipsBridgeAPI } from '@/types/bridge';

function createBridgeMock(): ChipsBridgeAPI {
  return {
    invoke: vi.fn(),
    on: vi.fn(() => () => undefined),
    once: vi.fn(() => () => undefined),
    emit: vi.fn(),
    dialog: {
      showOpenDialog: vi.fn(),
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
      isFullScreen: vi.fn(),
      setFullScreen: vi.fn(),
      setAlwaysOnTop: vi.fn(),
      openPlugin: vi.fn(),
      getInfo: vi.fn(),
    },
    plugin: {
      getSelf: vi.fn(),
      list: vi.fn(),
      get: vi.fn(),
      getCardPlugin: vi.fn(),
      getCardRuntimeContext: vi.fn(),
      getLayoutPlugin: vi.fn(),
      resolveFileUrl: vi.fn(),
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
  };
}

describe('viewer runtime gateway', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'chips', {
      configurable: true,
      writable: true,
      value: createBridgeMock(),
    });
  });

  it('invokes bridge namespace/action via runtime client', async () => {
    const chips = window.chips!;
    vi.mocked(chips.invoke).mockResolvedValue({ ok: true });

    const gateway = createViewerRuntimeGateway();
    const response = await gateway.invoke<{ ok: boolean }>('file', 'read', { path: '/tmp/a.card' });

    expect(response.ok).toBe(true);
    expect(chips.invoke).toHaveBeenCalledWith('file', 'read', { path: '/tmp/a.card' });
  });

  it('reads file content as bytes via file.read canonical action', async () => {
    const chips = window.chips!;
    vi.mocked(chips.invoke).mockResolvedValue({
      content: 'AQID',
      encoding: 'base64',
      size: 3,
    });

    const gateway = createViewerRuntimeGateway();
    const bytes = await gateway.readFileAsBytes('/tmp/demo.card');

    expect([...bytes]).toEqual([1, 2, 3]);
    expect(chips.invoke).toHaveBeenCalledWith('file', 'read', {
      path: '/tmp/demo.card',
      encoding: 'base64',
      mode: 'buffer',
    });
  });

  it('routes dialog and window calls through runtime transport adapters', async () => {
    const chips = window.chips!;
    vi.mocked(chips.dialog.showOpenDialog).mockResolvedValue(['/tmp/opened.card']);
    vi.mocked(chips.window.isFullScreen).mockResolvedValue(false);

    const gateway = createViewerRuntimeGateway();
    const selected = await gateway.showOpenFileDialog();
    await gateway.setWindowTitle('Demo Card - Chips Viewer');
    await gateway.toggleFullScreen();

    expect(selected).toBe('/tmp/opened.card');
    expect(chips.dialog.showOpenDialog).toHaveBeenCalledTimes(1);
    expect(chips.window.setTitle).toHaveBeenCalledWith('Demo Card - Chips Viewer');
    expect(chips.window.setFullScreen).toHaveBeenCalledWith(true);
  });

  it('subscribes theme/language events with dot semantic names', () => {
    const chips = window.chips!;
    const themeHandler = vi.fn();
    const languageHandler = vi.fn();

    const gateway = createViewerRuntimeGateway();
    const removeTheme = gateway.onThemeChanged(themeHandler);
    const removeLanguage = gateway.onLanguageChanged(languageHandler);

    const [themeEvent] = vi.mocked(chips.on).mock.calls[0] ?? [];
    const [languageEvent] = vi.mocked(chips.on).mock.calls[1] ?? [];

    expect(themeEvent).toBe('theme.changed');
    expect(languageEvent).toBe('language.changed');

    removeTheme();
    removeLanguage();
  });
});
