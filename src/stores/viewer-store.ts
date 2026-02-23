import type { ViewerAction, ViewerState } from '@/types/viewer';

const MIN_ZOOM = 25;
const MAX_ZOOM = 400;
const ZOOM_STEP = 10;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

export function createInitialViewerState(): ViewerState {
  return {
    mode: 'empty',
    filePath: null,
    cardName: null,
    errorMessage: null,
    unsupportedMessage: null,
    zoom: 100,
  };
}

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'start-loading':
      return {
        ...state,
        mode: 'loading',
        filePath: action.filePath,
        cardName: null,
        errorMessage: null,
        unsupportedMessage: null,
      };
    case 'set-ready':
      return {
        ...state,
        mode: 'ready',
        cardName: action.cardName,
        errorMessage: null,
        unsupportedMessage: null,
      };
    case 'set-error':
      return {
        ...state,
        mode: 'error',
        cardName: null,
        errorMessage: action.message,
        unsupportedMessage: null,
      };
    case 'set-unsupported':
      return {
        ...state,
        mode: 'unsupported',
        filePath: action.filePath,
        cardName: null,
        errorMessage: null,
        unsupportedMessage: action.message,
      };
    case 'close':
      return {
        ...state,
        mode: 'empty',
        filePath: null,
        cardName: null,
        errorMessage: null,
        unsupportedMessage: null,
      };
    case 'zoom-in':
      return {
        ...state,
        zoom: clampZoom(state.zoom + ZOOM_STEP),
      };
    case 'zoom-out':
      return {
        ...state,
        zoom: clampZoom(state.zoom - ZOOM_STEP),
      };
    case 'zoom-reset':
      return {
        ...state,
        zoom: 100,
      };
    default:
      return state;
  }
}
