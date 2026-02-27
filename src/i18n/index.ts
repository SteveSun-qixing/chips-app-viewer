import { enUS } from '@/locales/en-US';
import { zhCN } from '@/locales/zh-CN';

type SupportedLocale = 'zh-CN' | 'en-US';

type DictionaryRecord = Record<string, unknown>;

const dictionaries: Record<SupportedLocale, DictionaryRecord> = {
  'zh-CN': zhCN as DictionaryRecord,
  'en-US': enUS as DictionaryRecord,
};

function readValueByPath(source: DictionaryRecord, key: string): string | null {
  const segments = key.split('.');
  let cursor: unknown = source;

  for (const segment of segments) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) {
      return null;
    }
    cursor = (cursor as DictionaryRecord)[segment];
  }

  return typeof cursor === 'string' ? cursor : null;
}

function injectParams(template: string, params?: Record<string, string | number>): string {
  if (!params) {
    return template;
  }

  return Object.entries(params).reduce(
    (result, [key, value]) => result.split(`{${key}}`).join(String(value)),
    template,
  );
}

export function normalizeViewerLocale(locale: string | null | undefined): SupportedLocale {
  const value = (locale ?? '').trim().toLowerCase();

  if (value === 'en-us' || value.startsWith('en')) {
    return 'en-US';
  }

  return 'zh-CN';
}

export function translateViewer(
  locale: string | null | undefined,
  key: string,
  params?: Record<string, string | number>,
): string {
  const normalized = normalizeViewerLocale(locale);
  const dictionary = dictionaries[normalized];
  const fallback = dictionaries['zh-CN'];

  const template = readValueByPath(dictionary, key) ?? readValueByPath(fallback, key) ?? key;
  return injectParams(template, params);
}
