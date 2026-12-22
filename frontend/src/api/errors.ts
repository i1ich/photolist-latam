export type ErrorKind = 'unsupported' | 'network' | 'unidentified' | 'expired' | 'server'

/** Every failure the user can see: what happened, and what to do about it. */
export const ERROR_TEXT: Record<ErrorKind, { title: string; hint: string; canRetry: boolean }> = {
  unsupported: {
    title: 'No pudimos abrir esa imagen',
    hint: 'Tu navegador no reconoce el formato. Probá con una foto JPG, PNG o WebP.',
    canRetry: false,
  },
  network: {
    title: 'No pudimos conectarnos',
    hint: 'Revisá tu conexión a internet y volvé a intentar.',
    canRetry: true,
  },
  unidentified: {
    title: 'No reconocimos el artículo',
    hint: 'Probá con más luz, el artículo centrado y la marca o el modelo a la vista.',
    canRetry: false,
  },
  expired: {
    title: 'La foto ya no está disponible',
    hint: 'Volvé a intentar para subirla de nuevo.',
    canRetry: true,
  },
  server: {
    title: 'No pudimos analizar la foto',
    hint: 'El problema es nuestro, no de tu foto. Volvé a intentar en unos segundos.',
    canRetry: true,
  },
}

export class PhotoListError extends Error {
  constructor(readonly kind: ErrorKind) {
    super(ERROR_TEXT[kind].title)
    this.name = 'PhotoListError'
  }
}
