import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LANGUAGE_STORAGE_KEY, resolveLanguage, translate } from './locale.js';

const defaultLocale = { language: 'es', enabled: false, t: (key, values) => translate('es', key, values) };
const LocaleContext = createContext(defaultLocale);

function storedLanguage() {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch (error) {
    console.warn('[i18n] No se pudo leer el idioma guardado.', error);
    return null;
  }
}

export function LocaleProvider({ enabled = false, children }) {
  const [language, setLanguage] = useState(() => enabled
    ? resolveLanguage(storedLanguage(), navigator.languages?.length ? navigator.languages : [navigator.language])
    : 'es');
  const changeLanguage = useCallback(next => {
    if (next !== 'en' && next !== 'es') throw new Error(`Unsupported language: ${next}`);
    setLanguage(next);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch (error) {
      console.warn('[i18n] No se pudo guardar el idioma elegido.', error);
    }
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const value = useMemo(() => ({
    language, enabled, changeLanguage, t: (key, values) => translate(language, key, values),
  }), [language, enabled, changeLanguage]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}
