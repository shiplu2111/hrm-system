import type { WebsiteDictionary } from './dictionaries/en';
import {
  interpolate,
  type DictionaryKey,
  type TranslationParams,
} from './types';

function getByPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, segment) => {
    if (acc && typeof acc === 'object' && segment in acc) {
      return (acc as Record<string, unknown>)[segment];
    }
    return undefined;
  }, obj);
}

export function createTranslator(dict: WebsiteDictionary) {
  return function t(key: DictionaryKey<WebsiteDictionary>, params?: TranslationParams): string {
    const raw = getByPath(dict, key);
    if (typeof raw !== 'string') {
      return key;
    }
    return interpolate(raw, params);
  };
}
