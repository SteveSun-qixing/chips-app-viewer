import type {
  BridgePluginAPI,
  BridgePluginInfo,
  BridgePluginSelfInfo,
  ChipsBridgeAPI as SDKChipsBridgeAPI,
} from '@chips/sdk';

export interface ChipsDialogFileFilter {
  name: string;
  extensions: string[];
}

export interface ChipsOpenDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: ChipsDialogFileFilter[];
  multiSelections?: boolean;
  directory?: boolean;
}

export interface ChipsPluginListFilter {
  type?: 'app' | 'card' | 'layout' | 'module' | 'theme';
  capability?: string;
}

export type ChipsPluginInfo = BridgePluginInfo;
export type ChipsPluginSelfInfo = BridgePluginSelfInfo;

export interface ChipsCardPluginEntry {
  pluginId: string;
  rendererPath: string;
  editorPath: string;
}

export interface ChipsLayoutPluginEntry {
  pluginId: string;
  rendererPath: string;
  editorPath: string;
}

export interface ChipsWindowBridge {
  openPlugin(pluginId: string, params?: Record<string, unknown>): Promise<void>;
}

export interface ChipsDialogBridge {
  showOpenDialog(options?: ChipsOpenDialogOptions): Promise<string[] | null>;
}

export type ChipsPluginBridge = BridgePluginAPI;

export type ChipsBridgeAPI = SDKChipsBridgeAPI;

export interface FileReadResult {
  content: string;
  encoding: 'utf8' | 'base64' | 'binary';
  size: number;
}
