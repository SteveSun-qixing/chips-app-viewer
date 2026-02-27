import {
  ChipsButton,
  ChipsEmptyState,
  ChipsLoadingBoundary,
} from '@chips/component-library';

import type { ViewerMode } from '@/types/viewer';

interface ViewerStateOverlayProps {
  mode: ViewerMode;
  errorMessage: string | null;
  unsupportedMessage: string | null;
  t: (key: string, params?: Record<string, string | number>) => string;
  onOpenFile: () => void;
  onCloseCard: () => void;
}

function OverlayActions({
  closeLabel,
  openLabel,
  onCloseCard,
  onOpenFile,
}: {
  closeLabel: string;
  openLabel: string;
  onCloseCard: () => void;
  onOpenFile: () => void;
}) {
  return (
    <div className="viewer-overlay__actions" data-part="actions">
      <ChipsButton onClick={onCloseCard} aria-label={closeLabel}>
        {closeLabel}
      </ChipsButton>
      <ChipsButton onClick={onOpenFile} aria-label={openLabel}>
        {openLabel}
      </ChipsButton>
    </div>
  );
}

export function ViewerStateOverlay({
  mode,
  errorMessage,
  unsupportedMessage,
  t,
  onOpenFile,
  onCloseCard,
}: ViewerStateOverlayProps) {
  if (mode === 'ready') {
    return null;
  }

  if (mode === 'loading') {
    return (
      <div className="viewer-overlay" role="status" aria-live="polite" data-scope="viewer.overlay" data-state={mode}>
        <div data-part="panel">
          <ChipsLoadingBoundary
            loading
            className="viewer-overlay__panel viewer-overlay__panel--loading"
            fallback={
              <>
                <span className="viewer-overlay__spinner" />
                <p>{t('i18n.viewer.300004')}</p>
              </>
            }
          />
        </div>
      </div>
    );
  }

  if (mode === 'error') {
    return (
      <div className="viewer-overlay" role="alert" aria-live="assertive" data-scope="viewer.overlay" data-state={mode}>
        <div data-part="panel">
          <ChipsEmptyState className="viewer-overlay__panel viewer-overlay__panel--error">
            <h2>{t('i18n.viewer.300005')}</h2>
            <p>{errorMessage ?? t('i18n.viewer.300006')}</p>
            <OverlayActions
              closeLabel={t('i18n.viewer.300007')}
              openLabel={t('i18n.viewer.300008')}
              onCloseCard={onCloseCard}
              onOpenFile={onOpenFile}
            />
          </ChipsEmptyState>
        </div>
      </div>
    );
  }

  if (mode === 'unsupported') {
    return (
      <div className="viewer-overlay" role="alert" aria-live="assertive" data-scope="viewer.overlay" data-state={mode}>
        <div data-part="panel">
          <ChipsEmptyState className="viewer-overlay__panel viewer-overlay__panel--unsupported">
            <h2>{t('i18n.viewer.300009')}</h2>
            <p>{unsupportedMessage ?? t('i18n.viewer.300010')}</p>
            <OverlayActions
              closeLabel={t('i18n.viewer.300007')}
              openLabel={t('i18n.viewer.300014')}
              onCloseCard={onCloseCard}
              onOpenFile={onOpenFile}
            />
          </ChipsEmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="viewer-overlay" role="status" aria-live="polite" data-scope="viewer.overlay" data-state={mode}>
      <div data-part="panel">
        <ChipsEmptyState className="viewer-overlay__panel viewer-overlay__panel--empty">
          <h2>{t('i18n.viewer.300011')}</h2>
          <p>{t('i18n.viewer.300012')}</p>
          <div className="viewer-overlay__actions" data-part="actions">
            <ChipsButton onClick={onOpenFile} aria-label={t('i18n.viewer.300013')}>
              {t('i18n.viewer.300013')}
            </ChipsButton>
          </div>
        </ChipsEmptyState>
      </div>
    </div>
  );
}
