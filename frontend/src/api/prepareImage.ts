import { PhotoListError } from './errors'

const MAX_SIDE = 1600
const JPEG_QUALITY = 0.85

/**
 * Re-encodes any photo the browser can open as a JPEG of at most 1600 px.
 * This makes HEIC work where the browser decodes it, keeps uploads small on mobile data,
 * and drops EXIF metadata such as the GPS position.
 */
export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new PhotoListError('unsupported')
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new PhotoListError('unsupported')
    // JPEG has no transparency: without this, transparent PNG areas turn black.
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    if (!blob) throw new PhotoListError('unsupported')
    return blob
  } finally {
    bitmap.close()
  }
}
