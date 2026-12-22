import { beforeEach, describe, expect, it } from 'vitest'
import searchLinkVectors from '../../spec/vectors/search_link.jsonl?raw'
import { SITES, initialSite, saveSite } from './sites'

interface SearchLinkVector {
  in: { site: string | null }
  out: { ok?: { site: string; url: string } }
}

const vectors: SearchLinkVector[] = searchLinkVectors
  .split('\n').filter(line => line.trim()).map(line => JSON.parse(line))

describe('SITES', () => {
  it('matches the sites and hosts in the spec vectors', () => {
    const fromSpec = Object.fromEntries(
      vectors.flatMap(v => (v.out.ok ? [[v.out.ok.site, new URL(v.out.ok.url).host]] : [])))
    expect(Object.fromEntries(SITES.map(s => [s.code, s.searchHost]))).toEqual(fromSpec)
  })
})

describe('initialSite', () => {
  beforeEach(() => localStorage.clear())

  it('uses the first language with a supported region', () => {
    expect(initialSite(['en-US', 'es-419', 'es-AR', 'pt-BR'])).toBe('MLA')
    expect(initialSite(['pt-br'])).toBe('MLB')
  })

  it('falls back to Uruguay', () => {
    expect(initialSite(['es', 'en-US'])).toBe('MLU')
    expect(initialSite([])).toBe('MLU')
  })

  it('prefers a saved choice and ignores a corrupt one', () => {
    saveSite('MLC')
    expect(initialSite(['es-AR'])).toBe('MLC')
    localStorage.setItem('photolist.site', 'XYZ')
    expect(initialSite(['es-AR'])).toBe('MLA')
  })
})
