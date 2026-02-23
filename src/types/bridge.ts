export type {
  ChipsDialogFileFilter,
  ChipsOpenDialogOptions,
  ChipsPluginListFilter,
  ChipsPluginInfo,
  ChipsPluginSelfInfo,
  ChipsCardPluginEntry,
  ChipsLayoutPluginEntry,
  ChipsWindowBridge,
  ChipsDialogBridge,
  ChipsPluginBridge,
  ChipsBridgeAPI,
} from '@chips/sdk';

export interface ChipsCardPluginRuntimeContext {
  pluginId: string;
  cardType: string;
  rendererPath: string;
  rendererUrl: string;
  editorPath: string;
  editorUrl: string;
  permissions: string[];
  locale: string;
  vocabularyVersion: number;
  vocabulary: Record<string, string>;
  decisionSource?: 'user-selected' | 'default' | 'fallback';
}

export interface ChipsPluginBridgeRuntimeExtension {
  getCardRuntimeContext?: (
    cardType: string,
    locale?: string
  ) => Promise<ChipsCardPluginRuntimeContext | null>;
}

export interface FileReadResult {
  content: string;
  encoding: 'utf8' | 'base64' | 'binary';
  size: number;
}
