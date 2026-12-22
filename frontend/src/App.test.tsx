import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { PhotoListError } from './api/errors'
import { prepareImage } from './api/prepareImage'

// Decoding needs a real browser; everything after it runs for real against a fake server.
vi.mock('./api/prepareImage', () => ({ prepareImage: vi.fn() }))

const photo = new File(['x'], 'foto.heic', { type: 'image/heic' })
const RESULT = {
  item: { name: 'iPhone 13', brand: 'Apple', category: 'Celulares', confidence: 0.94 },
  market: {
    site: 'MLB', currency: '', priceMin: 0, priceMax: 0, priceMedian: 0, topListings: [],
    searchUrl: 'https://lista.mercadolivre.com.br/iphone-13',
  },
  cachedAt: null,
}

let analyze: () => Response | Promise<Response>
const fetchMock = vi.fn()

beforeEach(() => {
  localStorage.clear()
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => {}
  vi.mocked(prepareImage).mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
  analyze = () => Response.json(RESULT)
  fetchMock.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('/upload-url')) return Response.json({ uploadUrl: 'https://s3.test/put', imageKey: 'uploads/1.jpg' })
    if (url === 'https://s3.test/put') return new Response()
    return analyze()
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(cleanup)

const pick = () => userEvent.upload(screen.getByTestId('gallery-input'), photo)
const bodies = (path: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(path)).map(([, init]) => JSON.parse(init.body))

it('uploads the prepared image and links to the chosen country', async () => {
  render(<App />)
  await userEvent.selectOptions(screen.getByLabelText('País'), 'Brasil')
  await pick()

  const heading = await screen.findByRole('heading', { name: 'iPhone 13' })
  expect(document.activeElement).toBe(heading)
  expect(screen.getByRole('link', { name: /MercadoLibre Brasil/ }).getAttribute('href')).toBe(RESULT.market.searchUrl)
  expect(screen.getByRole('status').textContent).toContain('iPhone 13')
  expect(bodies('/upload-url')).toEqual([{ contentType: 'image/jpeg' }])
  expect(bodies('/analyze')).toEqual([{ imageKey: 'uploads/1.jpg', site: 'MLB' }])
})

it('retries with the same photo after a server error', async () => {
  analyze = () => new Response('', { status: 502 })
  render(<App />)
  await pick()
  await screen.findByRole('heading', { name: 'No pudimos analizar la foto' })

  analyze = () => Response.json(RESULT)
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
  await screen.findByRole('heading', { name: 'iPhone 13' })
})

it.each([
  ['422', () => new Response('', { status: 422 }), 'No reconocimos el artículo', false],
  ['404', () => new Response('', { status: 404 }), 'La foto ya no está disponible', true],
  ['no connection', () => Promise.reject(new TypeError('Failed to fetch')), 'No pudimos conectarnos', true],
])('explains %s in Spanish', async (_name, response, title, canRetry) => {
  analyze = response
  render(<App />)
  await pick()
  await screen.findByRole('heading', { name: title })
  expect(screen.queryByRole('button', { name: 'Reintentar' }) !== null).toBe(canRetry)
  expect(screen.queryByText(/failed to fetch/i)).toBeNull()
})

it('explains a file the browser cannot open, also when it is dropped', async () => {
  vi.mocked(prepareImage).mockRejectedValue(new PhotoListError('unsupported'))
  render(<App />)
  fireEvent.drop(screen.getByRole('heading', { level: 1 }), { dataTransfer: { files: [new File(['x'], 'a.pdf')] } })
  await screen.findByRole('heading', { name: 'No pudimos abrir esa imagen' })
  expect(fetchMock).not.toHaveBeenCalled()
})

it('ignores the answer of a cancelled analysis and accepts the same photo again', async () => {
  let answer!: (r: Response) => void
  analyze = () => new Promise(resolve => { answer = resolve })
  render(<App />)
  await pick()
  await waitFor(() => expect(bodies('/analyze')).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  answer(Response.json(RESULT))
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(screen.queryByRole('heading', { name: 'iPhone 13' })).toBeNull()

  analyze = () => Response.json(RESULT)
  await pick()
  await screen.findByRole('heading', { name: 'iPhone 13' })
})

it('asks to double-check when the confidence is low', async () => {
  analyze = () => Response.json({ ...RESULT, item: { ...RESULT.item, confidence: 0.55 } })
  render(<App />)
  await pick()
  await screen.findByText(/revisá que sea tu artículo/)
})
