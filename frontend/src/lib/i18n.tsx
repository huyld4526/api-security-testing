import { createContext, useContext } from 'react'

export type TargetType = 'REST_API' | 'WEB_APP' | 'MOBILE_APP'
export type Language = 'en' | 'vi'
export type LanguageContextValue = { lang: Language; setLang: (lang: Language) => void; t: (en: string, vi: string) => string }
export const LanguageContext = createContext<LanguageContextValue>({ lang: 'en', setLang: () => {}, t: (en) => en })
export const useLanguage = () => useContext(LanguageContext)
