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

export interface FileReadResult {
  content: string;
  encoding: 'utf8' | 'base64' | 'binary';
  size: number;
}
