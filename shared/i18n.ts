// English source strings double as fallback keys. Add locale modules here.
const locales: Record<string, Readonly<Record<string, string>>> = { en: {} };
export const language = import.meta.env.VITE_LANGUAGE || "en";
export const t = (key: string) => locales[language]?.[key] ?? key;
