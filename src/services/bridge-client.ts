import type { ChipsBridgeAPI } from '@/types/bridge';
import {
  invokeBridge,
  readBridgeFileAsBytes,
  requireBridge,
  type BridgeInvokeError,
} from '@chips/sdk';
import type { PluginInitPayload } from '@/types/plugin-init';
import { subscribePluginInit } from '@/utils/plugin-init';

export { invokeBridge };
export type { BridgeInvokeError };

export interface ViewerBridgeClient {
  showOpenFileDialog(): Promise<string | null>;
  readFileAsBytes(path: string): Promise<Uint8Array>;
  setWindowTitle(title: string): Promise<void>;
  toggleFullScreen(): Promise<void>;
  onPluginInit(handler: (payload: PluginInitPayload) => void): () => void;
  warmupPluginContext(): Promise<void>;
}

function getBridge(): ChipsBridgeAPI {
  return requireBridge<ChipsBridgeAPI>();
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

class ViewerBridgeClientImpl implements ViewerBridgeClient {
  public async showOpenFileDialog(): Promise<string | null> {
    const bridge = getBridge();
    const selected = await bridge.dialog.showOpenDialog({
      title: 'Open card file',
      filters: [
        { name: 'Chips Files', extensions: ['card', 'box'] },
        { name: 'Card Files', extensions: ['card'] },
        { name: 'Box Files', extensions: ['box'] },
      ],
      multiSelections: false,
    });

    return selected?.[0] ?? null;
  }

  public async readFileAsBytes(path: string): Promise<Uint8Array> {
    return readBridgeFileAsBytes(path);
  }

  public async setWindowTitle(title: string): Promise<void> {
    const bridge = getBridge();
    await bridge.window.setTitle(title);
  }

  public async toggleFullScreen(): Promise<void> {
    const bridge = getBridge();
    const isFullScreen = await bridge.window.isFullScreen();
    await bridge.window.setFullScreen(!isFullScreen);
  }

  public onPluginInit(handler: (payload: PluginInitPayload) => void): () => void {
    return subscribePluginInit(handler);
  }

  public async warmupPluginContext(): Promise<void> {
    try {
      const bridge = getBridge();
      await Promise.allSettled([
        bridge.plugin.getSelf(),
        bridge.plugin.list({ type: 'app' }),
        bridge.plugin.list({ type: 'card' }),
      ]);
    } catch (error) {
      console.warn('[Viewer] Plugin context warmup failed:', toErrorMessage(error));
    }
  }
}

export function createViewerBridgeClient(): ViewerBridgeClient {
  return new ViewerBridgeClientImpl();
}
