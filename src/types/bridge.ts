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

export interface ChipsPluginInfo {
  id: string;
  name: string;
  version: string;
  type: 'app' | 'card' | 'layout' | 'module' | 'theme';
  publisher: string;
  installPath: string;
  enabled: boolean;
}

export interface ChipsPluginSelfInfo {
  id: string;
  version: string;
  type: 'app' | 'card' | 'layout' | 'module' | 'theme';
  installPath: string;
}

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
  setTitle(title: string): Promise<void>;
  setFullScreen(flag: boolean): Promise<void>;
  isFullScreen(): Promise<boolean>;
}

export interface ChipsDialogBridge {
  showOpenDialog(options: ChipsOpenDialogOptions): Promise<string[] | null>;
}

export interface ChipsPluginBridge {
  getSelf(): Promise<ChipsPluginSelfInfo>;
  list(filter?: ChipsPluginListFilter): Promise<ChipsPluginInfo[]>;
  get?(pluginId: string): Promise<ChipsPluginInfo | null>;
  getCardPlugin?(cardType: string): Promise<ChipsCardPluginEntry | null>;
  getLayoutPlugin?(layoutType: string): Promise<ChipsLayoutPluginEntry | null>;
  resolveFileUrl?(pluginId: string, relativePath: string): Promise<string>;
}

export interface ChipsBridgeAPI {
  invoke<TResponse = unknown>(namespace: string, action: string, params?: unknown): Promise<TResponse>;
  window: ChipsWindowBridge;
  dialog: ChipsDialogBridge;
  plugin: ChipsPluginBridge;
  on?(eventName: string, handler: (payload: unknown) => void): (() => void) | void;
  once?(eventName: string, handler: (payload: unknown) => void): (() => void) | void;
}

export interface FileReadResult {
  content: string;
  encoding: 'utf8' | 'base64' | 'binary';
  size: number;
}
