import i18next from 'i18next'
import ar from './ar.json'
import en from './en.json'

export type Lang = 'ar' | 'en'

/** Offline i18n: bundled locales only, no backend, no network.
 *  Arabic is the default (RTL); English is the fallback. */
void i18next.init({
  lng: 'ar',
  fallbackLng: 'en',
  resources: {
    ar: { translation: ar },
    en: { translation: en },
  },
  interpolation: { escapeValue: false },
})

export const t = i18next.t.bind(i18next)

export function currentLang(): Lang {
  return (i18next.language === 'en' ? 'en' : 'ar') as Lang
}

export function isRtl(lang: Lang = currentLang()): boolean {
  return i18next.dir(lang) === 'rtl'
}

/** Switch language and mirror the document direction for RTL/LTR. */
export async function setLang(lang: Lang): Promise<void> {
  await i18next.changeLanguage(lang)
  document.documentElement.lang = lang
  document.documentElement.dir = i18next.dir(lang)
}

export function beaconName(i: number): string {
  return t(`beacons.${i}.name`)
}

export function beaconMemory(i: number): { name: string; voice: string; echo: string } {
  return {
    name: t(`beacons.${i}.name`),
    voice: t(`beacons.${i}.voice`),
    echo: t(`beacons.${i}.echo`),
  }
}

export function companionLine(key: string): string {
  return t(`companion.${key}`)
}

export function companionIdle(seed = Math.random()): string {
  const lines = i18next.t('companion.idle', { returnObjects: true }) as unknown as string[]
  return Array.isArray(lines) ? lines[Math.floor(seed * lines.length) % lines.length] : ''
}
