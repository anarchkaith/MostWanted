import { messages } from './messages.js';

export const LANGUAGE_STORAGE_KEY = 'mostwanted.language';

export function resolveLanguage(saved, languages = []) {
  if (saved === 'en' || saved === 'es') return saved;
  for (const language of languages) {
    const base = typeof language === 'string' ? language.toLowerCase().split('-')[0] : '';
    if (base === 'en' || base === 'es') return base;
  }
  return 'en';
}

export function translate(language, key, values = {}) {
  const message = messages[language]?.[key];
  if (typeof message !== 'string') throw new Error(`Missing translation: ${language}.${key}`);
  return message.replace(/\{(\w+)\}/g, (_match, name) => {
    if (!Object.hasOwn(values, name)) throw new Error(`Missing translation parameter: ${key}.${name}`);
    return String(values[name]);
  });
}
