import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type DragEvent, type RefObject } from 'react';

import { getCardService, type ViewerCardService } from '@/services/card-service';
import { getViewerRuntimeGateway, type ViewerRuntimeGateway } from '@/services/viewer-runtime-gateway';
import { createInitialViewerState, viewerReducer } from '@/stores/viewer-store';
import { extractLaunchFilePath } from '@/utils/plugin-init';
import { detectViewerFileKind, getFileNameFromPath, getNativeDroppedFilePath } from '@/utils/file-routing';
import { ViewerStateOverlay } from './ViewerStateOverlay';

const DEFAULT_WINDOW_TITLE = 'Chips Viewer';
const UNSUPPORTED_BOX_MESSAGE = '当前阶段不支持 .box 查看，请改为打开 .card 文件。';

interface ViewerPageProps {
  runtimeGateway?: ViewerRuntimeGateway;
  cardService?: ViewerCardService;
}

function waitForElement<TElement extends HTMLElement>(ref: RefObject<TElement | null>): Promise<TElement> {
  if (ref.current) {
    return Promise.resolve(ref.current);
  }

  return new Promise((resolve, reject) => {
    let attempts = 0;
    const maxAttempts = 24;

    const tick = () => {
      if (ref.current) {
        resolve(ref.current);
        return;
      }

      attempts += 1;
      if (attempts >= maxAttempts) {
        reject(new Error('Viewer container is unavailable.'));
        return;
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  });
}

function resolveErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

const IFRAME_WHEEL_SCRIPT = `
(function () {
  if (window.__chipsWheelForwarderInstalled) {
    return;
  }
  window.__chipsWheelForwarderInstalled = true;
  document.addEventListener('wheel', function (event) {
    window.parent.postMessage({ type: 'chips-card-wheel', deltaY: event.deltaY }, '*');
  }, { passive: true });
})();
`;

declare global {
  interface Window {
    __chipsWheelForwarderInstalled?: boolean;
  }
}

export function ViewerPage({ runtimeGateway, cardService }: ViewerPageProps) {
  const runtime = useMemo(() => runtimeGateway ?? getViewerRuntimeGateway(), [runtimeGateway]);
  const service = useMemo(() => cardService ?? getCardService(), [cardService]);

  const [viewerState, dispatch] = useReducer(viewerReducer, undefined, createInitialViewerState);
  const [isDragOver, setIsDragOver] = useState(false);

  const desktopRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const openTicketRef = useRef(0);

  const injectWheelForwarder = useCallback((iframe: HTMLIFrameElement) => {
    iframe.addEventListener('load', () => {
      try {
        const iframeDocument = iframe.contentDocument;
        if (!iframeDocument) {
          return;
        }

        const targetBody = iframeDocument.body;
        if (!targetBody) {
          return;
        }

        const script = iframeDocument.createElement('script');
        script.textContent = IFRAME_WHEEL_SCRIPT;
        targetBody.appendChild(script);
      } catch {
        // ignore cross-origin iframe
      }
    });
  }, []);

  const reconnectIframeObserver = useCallback(() => {
    const container = contentRef.current;
    if (!container) {
      return;
    }

    observerRef.current?.disconnect();
    observerRef.current = null;

    container.querySelectorAll('iframe').forEach((item) => injectWheelForwarder(item as HTMLIFrameElement));

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement)) {
            continue;
          }

          if (node.tagName === 'IFRAME') {
            injectWheelForwarder(node as HTMLIFrameElement);
          }

          node.querySelectorAll('iframe').forEach((iframe) => injectWheelForwarder(iframe as HTMLIFrameElement));
        }
      }
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
    });

    observerRef.current = observer;
  }, [injectWheelForwarder]);

  const syncWindowTitle = useCallback(
    async (path: string | null) => {
      const nextTitle = path ? `${getFileNameFromPath(path)} - ${DEFAULT_WINDOW_TITLE}` : DEFAULT_WINDOW_TITLE;
      try {
        await runtime.setWindowTitle(nextTitle);
      } catch (error) {
        console.warn('[Viewer] Failed to set window title:', resolveErrorMessage(error));
      }
    },
    [runtime],
  );

  const closeCard = useCallback(() => {
    openTicketRef.current += 1;
    service.destroyCurrentCard();
    dispatch({ type: 'close' });
    void syncWindowTitle(null);
  }, [service, syncWindowTitle]);

  const openCardFromBytes = useCallback(
    async (bytes: Uint8Array, ticket: number): Promise<void> => {
      const parsedCard = await service.parseCardBytes(bytes);
      if (ticket !== openTicketRef.current) {
        return;
      }

      const container = await waitForElement(contentRef);
      if (ticket !== openTicketRef.current) {
        return;
      }

      const mountResult = await service.renderParsedCard(parsedCard, container, {
        isolationMode: 'iframe',
        cardGap: 0,
        containerPadding: 0,
      });

      if (ticket !== openTicketRef.current) {
        mountResult.destroy?.();
        return;
      }

      if (!mountResult.success) {
        dispatch({
          type: 'set-error',
          message: mountResult.error ?? 'Card render failed',
        });
        return;
      }

      reconnectIframeObserver();
      dispatch({ type: 'set-ready', cardName: parsedCard.metadata?.name ?? null });
    },
    [reconnectIframeObserver, service],
  );

  const openByPath = useCallback(
    async (filePath: string): Promise<void> => {
      const normalizedPath = filePath.trim();
      const fileKind = detectViewerFileKind(normalizedPath);

      service.destroyCurrentCard();
      const ticket = openTicketRef.current + 1;
      openTicketRef.current = ticket;

      if (fileKind === 'box') {
        dispatch({
          type: 'set-unsupported',
          filePath: normalizedPath,
          message: UNSUPPORTED_BOX_MESSAGE,
        });
        await syncWindowTitle(normalizedPath);
        return;
      }

      if (fileKind !== 'card') {
        dispatch({
          type: 'set-error',
          message: `Unsupported file type: ${getFileNameFromPath(normalizedPath)}`,
        });
        await syncWindowTitle(null);
        return;
      }

      dispatch({ type: 'start-loading', filePath: normalizedPath });
      await syncWindowTitle(normalizedPath);

      try {
        const bytes = await runtime.readFileAsBytes(normalizedPath);
        if (ticket !== openTicketRef.current) {
          return;
        }

        await openCardFromBytes(bytes, ticket);
      } catch (error) {
        if (ticket !== openTicketRef.current) {
          return;
        }

        dispatch({
          type: 'set-error',
          message: resolveErrorMessage(error),
        });
      }
    },
    [openCardFromBytes, runtime, service, syncWindowTitle],
  );

  const openByDialog = useCallback(async (): Promise<void> => {
    try {
      const selectedPath = await runtime.showOpenFileDialog();
      if (!selectedPath) {
        return;
      }

      await openByPath(selectedPath);
    } catch (error) {
      dispatch({
        type: 'set-error',
        message: resolveErrorMessage(error),
      });
    }
  }, [openByPath, runtime]);

  const openDroppedFile = useCallback(
    async (file: File): Promise<void> => {
      const pathCandidate = getNativeDroppedFilePath(file);
      if (pathCandidate) {
        await openByPath(pathCandidate);
        return;
      }

      const pseudoPath = file.name.trim();
      const fileKind = detectViewerFileKind(pseudoPath);

      service.destroyCurrentCard();
      const ticket = openTicketRef.current + 1;
      openTicketRef.current = ticket;

      if (fileKind === 'box') {
        dispatch({
          type: 'set-unsupported',
          filePath: pseudoPath,
          message: UNSUPPORTED_BOX_MESSAGE,
        });
        await syncWindowTitle(pseudoPath);
        return;
      }

      if (fileKind !== 'card') {
        dispatch({
          type: 'set-error',
          message: `Unsupported file type: ${pseudoPath || 'unknown file'}`,
        });
        return;
      }

      dispatch({
        type: 'start-loading',
        filePath: pseudoPath,
      });
      await syncWindowTitle(pseudoPath);

      try {
        const buffer = await file.arrayBuffer();
        if (ticket !== openTicketRef.current) {
          return;
        }
        await openCardFromBytes(new Uint8Array(buffer), ticket);
      } catch (error) {
        if (ticket !== openTicketRef.current) {
          return;
        }

        dispatch({
          type: 'set-error',
          message: resolveErrorMessage(error),
        });
      }
    },
    [openByPath, openCardFromBytes, service, syncWindowTitle],
  );

  const handleDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    async (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      setIsDragOver(false);

      const droppedFile = event.dataTransfer.files?.[0];
      if (!droppedFile) {
        return;
      }

      await openDroppedFile(droppedFile);
    },
    [openDroppedFile],
  );

  useEffect(() => {
    const removePluginInit = runtime.onPluginInit((payload) => {
      const launchPath = extractLaunchFilePath(payload);
      if (!launchPath) {
        return;
      }

      void openByPath(launchPath);
    });

    void runtime.warmupPluginContext();

    return () => {
      removePluginInit();
    };
  }, [openByPath, runtime]);

  useEffect(() => {
    const removeThemeChanged = runtime.onThemeChanged(() => undefined);
    const removeLanguageChanged = runtime.onLanguageChanged(() => undefined);

    return () => {
      removeThemeChanged();
      removeLanguageChanged();
    };
  }, [runtime]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isControlPressed = event.ctrlKey || event.metaKey;

      if (isControlPressed && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        void openByDialog();
        return;
      }

      if (isControlPressed && (event.key === '+' || event.key === '=')) {
        event.preventDefault();
        dispatch({ type: 'zoom-in' });
        return;
      }

      if (isControlPressed && (event.key === '-' || event.key === '_')) {
        event.preventDefault();
        dispatch({ type: 'zoom-out' });
        return;
      }

      if (isControlPressed && event.key === '0') {
        event.preventDefault();
        dispatch({ type: 'zoom-reset' });
        return;
      }

      if (event.key === 'F11') {
        event.preventDefault();
        void runtime.toggleFullScreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openByDialog, runtime]);

  useEffect(() => {
    const handleBridgeMessage = (event: MessageEvent) => {
      if (!isRecord(event.data)) {
        return;
      }

      if (event.data.type === 'chips-card-wheel' && typeof event.data.deltaY === 'number') {
        desktopRef.current?.scrollBy({
          top: event.data.deltaY,
          behavior: 'auto',
        });
      }
    };

    window.addEventListener('message', handleBridgeMessage);
    return () => {
      window.removeEventListener('message', handleBridgeMessage);
    };
  }, []);

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      service.destroy();
    };
  }, [service]);

  const scaledStyle = useMemo(
    () => ({
      transform: `scale(${viewerState.zoom / 100})`,
      transformOrigin: 'top center',
    }),
    [viewerState.zoom],
  );

  return (
    <div
      className={`viewer-shell ${isDragOver ? 'viewer-shell--drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <main ref={desktopRef} className="viewer-desktop">
        <section className="viewer-card-shell">
          <div ref={contentRef} className="viewer-card-content" style={scaledStyle} data-testid="card-content" />
        </section>

        <ViewerStateOverlay
          mode={viewerState.mode}
          errorMessage={viewerState.errorMessage}
          unsupportedMessage={viewerState.unsupportedMessage}
          onOpenFile={() => void openByDialog()}
          onCloseCard={closeCard}
        />
      </main>

      {isDragOver ? (
        <div className="viewer-drop-hint" role="status">
          <p>Drop a `.card` file to open</p>
        </div>
      ) : null}
    </div>
  );
}
