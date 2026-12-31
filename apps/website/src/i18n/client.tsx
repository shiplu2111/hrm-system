'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { WebsiteDictionary } from './dictionaries/en';
import { createTranslator } from './translator';
import {
  DEFAULT_LOCALE,
  type DictionaryKey,
  type TranslationParams,
  type WebsiteLocale,
} from './types';

interface WebsiteI18nContextValue {
  locale: WebsiteLocale;
  dictionary: WebsiteDictionary;
  t: (key: DictionaryKey<WebsiteDictionary>, params?: TranslationParams) => string;
}

const emptyDictionary = {} as WebsiteDictionary;

const WebsiteI18nContext = createContext<WebsiteI18nContextValue>({
  locale: DEFAULT_LOCALE,
  dictionary: emptyDictionary,
  t: (key) => key,
});

interface WebsiteI18nProviderProps {
  locale?: WebsiteLocale;
  dictionary?: WebsiteDictionary;
  children: ReactNode;
}

export function WebsiteI18nProvider({
  locale = DEFAULT_LOCALE,
  dictionary = emptyDictionary,
  children,
}: WebsiteI18nProviderProps) {
  const value = useMemo<WebsiteI18nContextValue>(
    () => ({
      locale,
      dictionary,
      t: createTranslator(dictionary),
    }),
    [locale, dictionary],
  );

  return <WebsiteI18nContext.Provider value={value}>{children}</WebsiteI18nContext.Provider>;
}

export function useWebsiteI18n(): WebsiteI18nContextValue {
  return useContext(WebsiteI18nContext);
}
