import { SITES } from '../sites'
import type { SiteCode } from '../sites'
import { PhotoListError } from './errors'
import { prepareImage } from './prepareImage'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? ''
const IS_MOCK = import.meta.env.VITE_MOCK === 'true'

export interface Listing {
  title: string
  price: number
  currency: string
  condition: string
  url: string
  thumbnail?: string
}

export interface ItemInfo {
  name: string
  brand?: string
  category?: string
  confidence: number
}

export interface MarketInfo {
  site: string
  currency: string
  priceMin: number
  priceMax: number
  priceMedian: number
  topListings: Listing[]
  searchUrl?: string
}

export interface AnalyzeResult {
  item: ItemInfo
  market: MarketInfo
  analyzedAt?: string
  cachedAt?: string | null
}

/** The stages the user waits through, in order. */
export type Stage = 'uploading' | 'identifying'

export interface AnalyzeOptions {
  site: SiteCode
  signal: AbortSignal
  onStage: (stage: Stage) => void
}

const MOCK_ITEMS: { item: ItemInfo; slug: string }[] = [
  { item: { name: 'iPhone 13 128GB', brand: 'Apple', category: 'Celulares', confidence: 0.94 }, slug: 'iphone-13-128gb' },
  { item: { name: 'Samsung Galaxy S22', brand: 'Samsung', category: 'Celulares', confidence: 0.87 }, slug: 'samsung-galaxy-s22' },
  { item: { name: 'Zapatillas Nike Air Max 90', brand: 'Nike', category: 'Ropa y Calzado', confidence: 0.62 }, slug: 'zapatillas-nike-air-max-90' },
]

let mockIndex = 0

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
  })
}

async function analyzePhotoMock({ site, signal, onStage }: AnalyzeOptions): Promise<AnalyzeResult> {
  onStage('uploading')
  await wait(700, signal)
  onStage('identifying')
  await wait(1500, signal)
  const { item, slug } = MOCK_ITEMS[mockIndex++ % MOCK_ITEMS.length]
  const host = SITES.find(s => s.code === site)!.searchHost
  return {
    item,
    market: {
      site, currency: '', priceMin: 0, priceMax: 0, priceMedian: 0, topListings: [],
      searchUrl: `https://${host}/${slug}`,
    },
    analyzedAt: new Date().toISOString(),
    cachedAt: null,
  }
}

/** fetch rejects only when no response arrived; the browser's own message for that is in English. */
async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (err) {
    if (init.signal?.aborted) throw err
    throw new PhotoListError('network')
  }
}

function postJson(path: string, body: unknown, signal: AbortSignal) {
  return request(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

/** @throws PhotoListError for every failure, or the abort reason when the signal is aborted. */
export async function analyzePhoto(file: File, options: AnalyzeOptions): Promise<AnalyzeResult> {
  const { site, signal, onStage } = options
  if (IS_MOCK) return analyzePhotoMock(options)

  onStage('uploading')
  const image = await prepareImage(file)
  signal.throwIfAborted()

  // Step 1: get pre-signed upload URL
  const uploadRes = await postJson('/upload-url', { contentType: image.type }, signal)
  if (!uploadRes.ok) throw new PhotoListError('server')
  const { uploadUrl, imageKey } = await uploadRes.json()

  // Step 2: upload image directly to S3 (Content-Type must match the signed type)
  const s3Res = await request(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': image.type },
    body: image,
    signal,
  })
  if (!s3Res.ok) throw new PhotoListError('server')

  // Step 3: analyze
  onStage('identifying')
  const analyzeRes = await postJson('/analyze', { imageKey, site }, signal)
  if (analyzeRes.status === 422) throw new PhotoListError('unidentified')
  if (analyzeRes.status === 404) throw new PhotoListError('expired')
  if (!analyzeRes.ok) throw new PhotoListError('server')
  return analyzeRes.json()
}
