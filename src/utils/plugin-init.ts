import type { PluginInitPayload } from '@/types/plugin-init';

const PLUGIN_INIT_EVENT = 'chips:plugin-init';

type PluginInitListener = (payload: PluginInitPayload) => void;

const listeners = new Set<PluginInitListener>();
let pendingPayload: PluginInitPayload | null = null;
let attached = false;

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

export function parsePluginInitPayload(payload: unknown): PluginInitPayload | null {
  const record = toRecord(payload);
  if (!record) {
    return null;
  }

  const pluginId = typeof record.pluginId === 'string' ? record.pluginId : undefined;
  const timestamp = typeof record.timestamp === 'number' ? record.timestamp : undefined;
  const launchParamsRecord = toRecord(record.launchParams);

  return {
    ...(pluginId ? { pluginId } : {}),
    ...(launchParamsRecord
      ? {
          launchParams: {
            ...(typeof launchParamsRecord.reason === 'string'
              ? { reason: launchParamsRecord.reason }
              : {}),
            ...(typeof launchParamsRecord.source === 'string'
              ? { source: launchParamsRecord.source }
              : {}),
            ...(typeof launchParamsRecord.requestedAt === 'string'
              ? { requestedAt: launchParamsRecord.requestedAt }
              : {}),
            ...(toRecord(launchParamsRecord.file)
              ? {
                  file: {
                    ...(typeof (launchParamsRecord.file as Record<string, unknown>).path === 'string'
                      ? { path: String((launchParamsRecord.file as Record<string, unknown>).path) }
                      : {}),
                    ...(typeof (launchParamsRecord.file as Record<string, unknown>).extension === 'string'
                      ? { extension: String((launchParamsRecord.file as Record<string, unknown>).extension) }
                      : {}),
                    ...(typeof (launchParamsRecord.file as Record<string, unknown>).kind === 'string'
                      ? { kind: String((launchParamsRecord.file as Record<string, unknown>).kind) }
                      : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(typeof timestamp === 'number' ? { timestamp } : {}),
  };
}

export function extractLaunchFilePath(payload: PluginInitPayload): string | null {
  const rawPath = payload.launchParams?.file?.path;
  if (typeof rawPath !== 'string') {
    return null;
  }

  const normalized = rawPath.trim();
  return normalized.length > 0 ? normalized : null;
}

function dispatchPluginInit(payload: PluginInitPayload): void {
  if (listeners.size === 0) {
    pendingPayload = payload;
    return;
  }

  for (const listener of listeners) {
    listener(payload);
  }
}

function handlePluginInitEvent(event: Event): void {
  const customEvent = event as CustomEvent<unknown>;
  const parsed = parsePluginInitPayload(customEvent.detail);
  if (!parsed) {
    return;
  }

  dispatchPluginInit(parsed);
}

export function ensurePluginInitListener(): void {
  if (attached || typeof window === 'undefined') {
    return;
  }

  window.addEventListener(PLUGIN_INIT_EVENT, handlePluginInitEvent as EventListener);
  attached = true;
}

export function subscribePluginInit(listener: PluginInitListener): () => void {
  ensurePluginInitListener();
  listeners.add(listener);

  if (pendingPayload) {
    const payload = pendingPayload;
    pendingPayload = null;
    listener(payload);
  }

  return () => {
    listeners.delete(listener);
  };
}

export function __resetPluginInitForTests(): void {
  listeners.clear();
  pendingPayload = null;

  if (attached && typeof window !== 'undefined') {
    window.removeEventListener(PLUGIN_INIT_EVENT, handlePluginInitEvent as EventListener);
  }

  attached = false;
}
