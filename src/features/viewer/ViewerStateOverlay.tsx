import { ChipsButton } from '@chips/component-library';

import type { ViewerMode } from '@/types/viewer';

interface ViewerStateOverlayProps {
  mode: ViewerMode;
  errorMessage: string | null;
  unsupportedMessage: string | null;
  onOpenFile: () => void;
  onCloseCard: () => void;
}

export function ViewerStateOverlay({
  mode,
  errorMessage,
  unsupportedMessage,
  onOpenFile,
  onCloseCard,
}: ViewerStateOverlayProps) {
  if (mode === 'ready') {
    return null;
  }

  if (mode === 'loading') {
    return (
      <div className="viewer-overlay" role="status" aria-live="polite">
        <div className="viewer-overlay__panel viewer-overlay__panel--loading">
          <span className="viewer-overlay__spinner" />
          <p>Loading card...</p>
        </div>
      </div>
    );
  }

  if (mode === 'error') {
    return (
      <div className="viewer-overlay" role="alert">
        <div className="viewer-overlay__panel viewer-overlay__panel--error">
          <h2>无法打开卡片</h2>
          <p>{errorMessage ?? 'Unknown error'}</p>
          <div className="viewer-overlay__actions">
            <ChipsButton onClick={onCloseCard}>关闭</ChipsButton>
            <ChipsButton onClick={onOpenFile}>重新打开</ChipsButton>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'unsupported') {
    return (
      <div className="viewer-overlay" role="alert">
        <div className="viewer-overlay__panel viewer-overlay__panel--unsupported">
          <h2>.box 暂不支持</h2>
          <p>{unsupportedMessage ?? '当前阶段不支持 .box 查看。'}</p>
          <div className="viewer-overlay__actions">
            <ChipsButton onClick={onCloseCard}>关闭</ChipsButton>
            <ChipsButton onClick={onOpenFile}>打开 .card</ChipsButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="viewer-overlay" role="status">
      <div className="viewer-overlay__panel viewer-overlay__panel--empty">
        <h2>打开卡片开始查看</h2>
        <p>支持通过对话框、拖拽或启动参数加载 `.card` 文件。</p>
        <ChipsButton onClick={onOpenFile}>打开文件</ChipsButton>
      </div>
    </div>
  );
}
