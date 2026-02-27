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

describe('Viewer component contract', () => {
  it('keeps page and card-shell contract markers', () => {
    const runtimeGateway = createRuntimeGatewayMock();
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    expect(document.querySelector('[data-scope="viewer.page"][data-state="empty"]')).toBeInTheDocument();
    expect(document.querySelector('[data-part="card-shell"]')).toBeInTheDocument();
    expect(document.querySelector('[data-scope="chips-workbench-card-shell"][data-part="root"]')).toBeInTheDocument();
    expect(document.querySelector('[data-scope="chips-workbench-card-shell"] [data-part="body"]')).toBeInTheDocument();
  });

  it('exposes loading semantics through viewer and chips contracts', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: '打开文件' }));

    await waitFor(() => {
      expect(document.querySelector('[data-scope="viewer.overlay"][data-state="loading"][role="status"]')).toBeInTheDocument();
      expect(document.querySelector('[data-scope="chips-loading-boundary"][data-part="root"][data-state="loading"]')).toBeInTheDocument();
      expect(document.querySelector('[data-scope="chips-loading-boundary"] [data-part="loading"][aria-busy]')).toBeInTheDocument();
    });

    resolveRead(new Uint8Array([1, 2, 3]));
    await waitFor(() => {
      expect(service.parseCardBytes).toHaveBeenCalledTimes(1);
    });
  });

  it('exposes error semantics with non-degraded actions', async () => {
    const runtimeGateway = createRuntimeGatewayMock({
      showOpenFileDialog: vi.fn(async () => '/tmp/demo.card'),
      readFileAsBytes: vi.fn(async () => {
        throw new Error('read failed');
      }),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);
    fireEvent.click(screen.getByRole('button', { name: '打开文件' }));

    await waitFor(() => {
      expect(document.querySelector('[data-scope="viewer.overlay"][data-state="error"][role="alert"]')).toBeInTheDocument();
      expect(document.querySelector('[data-scope="viewer.overlay"][aria-live="assertive"]')).toBeInTheDocument();
      expect(document.querySelector('[data-scope="chips-empty-state"][data-part="root"]')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '重新打开' })).toBeInTheDocument();
    });
  });

  it('exposes unsupported semantics with expected action labels', async () => {
    const runtimeGateway = createRuntimeGatewayMock({
      showOpenFileDialog: vi.fn(async () => '/tmp/demo.box'),
    });
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);
    fireEvent.click(screen.getByRole('button', { name: '打开文件' }));

    await waitFor(() => {
      expect(document.querySelector('[data-scope="viewer.overlay"][data-state="unsupported"][role="alert"]')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '打开 .card' })).toBeInTheDocument();
    });
  });

  it('keeps drag hint semantics while drag state toggles', () => {
    const runtimeGateway = createRuntimeGatewayMock();
    const service = createCardServiceMock();

    render(<ViewerPage runtimeGateway={runtimeGateway} cardService={service} />);

    const shell = document.querySelector('.viewer-shell');
    if (!shell) {
      throw new Error('Viewer shell is unavailable in test');
    }

    fireEvent.dragOver(shell);
    expect(document.querySelector('[data-part="drop-hint"][role="status"]')).toBeInTheDocument();

    fireEvent.dragLeave(shell);
    expect(document.querySelector('[data-part="drop-hint"]')).not.toBeInTheDocument();
  });
});
