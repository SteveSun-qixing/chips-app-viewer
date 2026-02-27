import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ParsedCardData } from '@chips/sdk';

import { ViewerPage } from '@/features/viewer/ViewerPage';
import type { ViewerCardService } from '@/services/card-service';
import type { ViewerRuntimeGateway } from '@/services/viewer-runtime-gateway';
import type { ViewerThemeRuntimeSnapshot } from '@/services/viewer-theme-runtime';

function createRuntimeGatewayMock(overrides?: Partial<ViewerRuntimeGateway>): ViewerRuntimeGateway {
  const defaultThemeSnapshot: ViewerThemeRuntimeSnapshot = {
    themeId: 'chips-official.default-theme',
    css: '',
    tokens: {},
  };

  return {
    invoke: vi.fn(async () => ({} as unknown)) as ViewerRuntimeGateway['invoke'],
    showOpenFileDialog: vi.fn(async () => null),
    readFileAsBytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
    setWindowTitle: vi.fn(async () => undefined),
    toggleFullScreen: vi.fn(async () => undefined),
    onPluginInit: vi.fn(() => () => undefined),
    onThemeChanged: vi.fn(() => () => undefined),
    onLanguageChanged: vi.fn(() => () => undefined),
    getThemeRuntimeSnapshot: vi.fn(async () => defaultThemeSnapshot),
    getCurrentLocale: vi.fn(async () => 'zh-CN'),
    warmupPluginContext: vi.fn(async () => undefined),
    getCardPlugin: vi.fn(async () => null),
    resolvePluginFileUrl: vi.fn(async () => ''),
    ...overrides,
  };
}

function createCardServiceMock(overrides?: Partial<ViewerCardService>): ViewerCardService {
  const defaults: ViewerCardService = {
    parseCardBytes: vi.fn(async () => ({
      metadata: { name: 'Demo Card' },
      structure: { structure: [] },
      baseCards: [],
    } as unknown as ParsedCardData)),
    renderParsedCard: vi.fn(async () => ({
      success: true,
      container: document.createElement('div'),
      mountedCards: [],
      destroy: () => undefined,
    })),
    broadcastThemeChange: vi.fn(() => undefined),
    broadcastLanguageChange: vi.fn(() => undefined),
    destroyCurrentCard: vi.fn(() => undefined),
    destroy: vi.fn(() => undefined),
  };

  return {
    ...defaults,
    ...overrides,
    broadcastThemeChange: overrides?.broadcastThemeChange ?? defaults.broadcastThemeChange,
    broadcastLanguageChange: overrides?.broadcastLanguageChange ?? defaults.broadcastLanguageChange,
  };
}

describe('ViewerPage', () => {
  it('renders empty state by default', () => {
    const runtimeGateway = createRuntimeGatewayMock();
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    expect(screen.getByText('打开卡片开始查看')).toBeInTheDocument();
    expect(document.querySelector('[data-scope="viewer.page"]')).toBeInTheDocument();
    expect(document.querySelector('[data-scope="chips-workbench-card-shell"][data-part="root"]')).toBeInTheDocument();
    expect(document.querySelector('[data-scope="chips-empty-state"][data-part="root"]')).toBeInTheDocument();
  });

  it('shows unsupported state when opening .box file', async () => {
    const runtimeGateway = createRuntimeGatewayMock({
      showOpenFileDialog: vi.fn(async () => '/tmp/demo.box'),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    fireEvent.click(screen.getAllByText('打开文件')[0]);

    await waitFor(() => {
      expect(screen.getByText('.box 暂不支持')).toBeInTheDocument();
    });

    expect(service.parseCardBytes).not.toHaveBeenCalled();
  });

  it('shows loading state when opening .card', async () => {
    let resolveRead: (value: Uint8Array) => void = () => undefined;
    const runtimeGateway = createRuntimeGatewayMock({
      showOpenFileDialog: vi.fn(async () => '/tmp/demo.card'),
      readFileAsBytes: vi.fn(
        async () =>
          await new Promise<Uint8Array>((resolve) => {
            resolveRead = resolve;
          }),
      ),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    fireEvent.click(screen.getAllByText('打开文件')[0]);

    await waitFor(() => {
      expect(screen.getByText('正在加载卡片...')).toBeInTheDocument();
      expect(document.querySelector('[data-scope="chips-loading-boundary"][data-part="root"]')).toBeInTheDocument();
    });

    resolveRead(new Uint8Array([1, 2, 3]));

    await waitFor(() => {
      expect(service.parseCardBytes).toHaveBeenCalledTimes(1);
    });
  });

  it('shows error state when file read fails', async () => {
    const runtimeGateway = createRuntimeGatewayMock({
      showOpenFileDialog: vi.fn(async () => '/tmp/demo.card'),
      readFileAsBytes: vi.fn(async () => {
        throw new Error('read failed');
      }),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    fireEvent.click(screen.getAllByText('打开文件')[0]);

    await waitFor(() => {
      expect(screen.getByText('无法打开卡片')).toBeInTheDocument();
      expect(screen.getByText('read failed')).toBeInTheDocument();
    });
  });

  it('supports drag-and-drop without native file path', async () => {
    const runtimeGateway = createRuntimeGatewayMock();
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    const droppedFile = {
      name: 'drag.card',
      arrayBuffer: vi.fn(async () => new Uint8Array([1, 2, 3]).buffer),
    } as unknown as File;

    const shell = document.querySelector('.viewer-shell');
    if (!shell) {
      throw new Error('Viewer shell is unavailable in test');
    }

    fireEvent.drop(shell, {
      dataTransfer: {
        files: [droppedFile],
      },
    });

    await waitFor(() => {
      expect(service.parseCardBytes).toHaveBeenCalledTimes(1);
    });
  });

  it('supports keyboard zoom shortcuts', async () => {
    const runtimeGateway = createRuntimeGatewayMock();
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);
    const content = screen.getByTestId('card-content');

    expect(content).toHaveStyle({ transform: 'scale(1)' });

    fireEvent.keyDown(window, { key: '=', ctrlKey: true });
    expect(content).toHaveStyle({ transform: 'scale(1.1)' });

    fireEvent.keyDown(window, { key: '-', ctrlKey: true });
    expect(content).toHaveStyle({ transform: 'scale(1)' });

    fireEvent.keyDown(window, { key: '=', ctrlKey: true });
    fireEvent.keyDown(window, { key: '0', ctrlKey: true });
    expect(content).toHaveStyle({ transform: 'scale(1)' });
  });

  it('broadcasts theme and language changes to runtime card sessions', async () => {
    const themeChangedHandlers: Array<Parameters<ViewerRuntimeGateway['onThemeChanged']>[0]> = [];
    const languageChangedHandlers: Array<Parameters<ViewerRuntimeGateway['onLanguageChanged']>[0]> = [];

    const runtimeGateway = createRuntimeGatewayMock({
      onThemeChanged: vi.fn((handler) => {
        themeChangedHandlers.push(handler);
        return () => undefined;
      }),
      onLanguageChanged: vi.fn((handler) => {
        languageChangedHandlers.push(handler);
        return () => undefined;
      }),
      getThemeRuntimeSnapshot: vi.fn(async () => ({
        themeId: 'chips-official.macaron',
        css: ':root { --chips-sys-color-brand: #ff6699; }',
        tokens: {
          '--chips-sys-color-brand': '#ff6699',
        },
      })),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    const themeChangedHandler = themeChangedHandlers[0];
    const languageChangedHandler = languageChangedHandlers[0];
    if (!themeChangedHandler || !languageChangedHandler) {
      throw new Error('Runtime event handlers were not registered.');
    }

    await themeChangedHandler({ themeId: 'chips-official.macaron' });
    languageChangedHandler({ locale: 'en-US' });

    await waitFor(() => {
      expect(service.broadcastThemeChange).toHaveBeenCalledWith(
        ':root { --chips-sys-color-brand: #ff6699; }',
        { '--chips-sys-color-brand': '#ff6699' },
        'chips-official.macaron',
      );
    });
    expect(service.broadcastLanguageChange).toHaveBeenCalledWith('en-US');
  });
});
