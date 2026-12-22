/** MercadoLibre marketplaces the API accepts. Checked against spec/vectors/search_link.jsonl. */
export const SITES = [
  { code: 'MLA', country: 'Argentina', searchHost: 'listado.mercadolibre.com.ar' },
  { code: 'MLB', country: 'Brasil', searchHost: 'lista.mercadolivre.com.br' },
  { code: 'MLC', country: 'Chile', searchHost: 'listado.mercadolibre.cl' },
  { code: 'MCO', country: 'Colombia', searchHost: 'listado.mercadolibre.com.co' },
  { code: 'MLM', country: 'México', searchHost: 'listado.mercadolibre.com.mx' },
  { code: 'MPE', country: 'Perú', searchHost: 'listado.mercadolibre.com.pe' },
  { code: 'MLU', country: 'Uruguay', searchHost: 'listado.mercadolibre.com.uy' },
  { code: 'MLV', country: 'Venezuela', searchHost: 'listado.mercadolibre.com.ve' },
] as const

export type SiteCode = (typeof SITES)[number]['code']

const DEFAULT_SITE: SiteCode = 'MLU'
const STORAGE_KEY = 'photolist.site'

const SITE_BY_REGION: Record<string, SiteCode> = {
  AR: 'MLA', BR: 'MLB', CL: 'MLC', CO: 'MCO', MX: 'MLM', PE: 'MPE', UY: 'MLU', VE: 'MLV',
}

function isSiteCode(value: string | null): value is SiteCode {
  return SITES.some(s => s.code === value)
}

export function countryName(code: string): string {
  return SITES.find(s => s.code === code)?.country ?? code
}

/** The saved choice, else the country in the browser language (es-AR), else Uruguay. */
export function initialSite(languages: readonly string[] = navigator.languages): SiteCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isSiteCode(saved)) return saved
  } catch {
    // Storage can be blocked; fall through to the language.
  }
  for (const language of languages) {
    const site = SITE_BY_REGION[language.split('-')[1]?.toUpperCase()]
    if (site) return site
  }
  return DEFAULT_SITE
}

export function saveSite(code: SiteCode) {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // The choice still applies to this visit.
  }
}
