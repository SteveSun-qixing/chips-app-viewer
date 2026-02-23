export type ViewerMode = 'empty' | 'loading' | 'ready' | 'error' | 'unsupported';

export interface ViewerState {
  mode: ViewerMode;
  filePath: string | null;
  cardName: string | null;
  errorMessage: string | null;
  unsupportedMessage: string | null;
  zoom: number;
}

export type ViewerAction =
  | { type: 'start-loading'; filePath: string }
  | { type: 'set-ready'; cardName: string | null }
  | { type: 'set-error'; message: string }
  | { type: 'set-unsupported'; filePath: string; message: string }
  | { type: 'close' }
  | { type: 'zoom-in' }
  | { type: 'zoom-out' }
  | { type: 'zoom-reset' };
