import { useEffect, useRef, useState } from 'react'
import AnalysisProgress from './components/AnalysisProgress'
import ErrorPanel from './components/ErrorPanel'
import PhotoUploader from './components/PhotoUploader'
import ResultCard from './components/ResultCard'
import { CameraIcon } from './components/icons'
import { ERROR_TEXT, PhotoListError } from './api/errors'
import type { ErrorKind } from './api/errors'
import { analyzePhoto } from './api/photolist'
import type { AnalyzeResult, Stage } from './api/photolist'
import { initialSite, saveSite } from './sites'
import type { SiteCode } from './sites'

/** One value for the whole screen, so states such as "loading with an old error" cannot exist. */
type Screen =
  | { name: 'idle' }
  | { name: 'analyzing'; file: File; stage: Stage }
  | { name: 'error'; file: File; kind: ErrorKind }
  | { name: 'result'; file: File; result: AnalyzeResult }

function announcement(screen: Screen): string {
  switch (screen.name) {
    case 'idle': return ''
    case 'analyzing': return screen.stage === 'uploading' ? 'Subiendo la foto' : 'Reconociendo el artículo'
    case 'error': return `${ERROR_TEXT[screen.kind].title}. ${ERROR_TEXT[screen.kind].hint}`
    case 'result': return `Artículo reconocido: ${screen.result.item.name}`
  }
}

function PhotoPreview({ file, busy }: { file: File; busy: boolean }) {
  const [url, setUrl] = useState<string>()
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    setBroken(false)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  return (
    <div className={`preview${busy ? ' is-busy' : ''}${broken ? ' is-empty' : ''}`}>
      {url && !broken
        ? <img src={url} alt="Tu foto" onError={() => setBroken(true)} />
        : <CameraIcon size={40} />}
    </div>
  )
}

function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'idle' })
  const [site, setSite] = useState<SiteCode>(() => initialSite())
  const running = useRef<AbortController | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => running.current?.abort(), [])

  // The control that had focus is gone by now; without this, keyboard users restart from the top.
  useEffect(() => {
    if (screen.name === 'result' || screen.name === 'error') headingRef.current?.focus()
  }, [screen.name])

  const analyze = async (file: File) => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const { signal } = controller
    // A cancelled or replaced run must not touch the screen.
    const show = (next: Screen) => { if (!signal.aborted) setScreen(next) }

    show({ name: 'analyzing', file, stage: 'uploading' })
    try {
      const result = await analyzePhoto(file, {
        site,
        signal,
        onStage: stage => show({ name: 'analyzing', file, stage }),
      })
      show({ name: 'result', file, result })
    } catch (err) {
      show({ name: 'error', file, kind: err instanceof PhotoListError ? err.kind : 'server' })
    }
  }

  const reset = () => {
    running.current?.abort()
    setScreen({ name: 'idle' })
  }

  const changeSite = (next: SiteCode) => {
    setSite(next)
    saveSite(next)
  }

  return (
    <>
      <header className="topbar">
        <span className="brand"><CameraIcon size={24} /> PhotoList <span className="brand-accent">LATAM</span></span>
      </header>

      <main>
        <p className="visually-hidden" role="status">{announcement(screen)}</p>

        {screen.name === 'idle' ? (
          <PhotoUploader site={site} onSiteChange={changeSite} onPhotoSelected={analyze} />
        ) : (
          <section className="card">
            <PhotoPreview file={screen.file} busy={screen.name === 'analyzing'} />
            {screen.name === 'analyzing' && <AnalysisProgress stage={screen.stage} onCancel={reset} />}
            {screen.name === 'error' && (
              <ErrorPanel kind={screen.kind} headingRef={headingRef} onRetry={() => analyze(screen.file)} onReset={reset} />
            )}
            {screen.name === 'result' && <ResultCard result={screen.result} headingRef={headingRef} onReset={reset} />}
          </section>
        )}
      </main>
    </>
  )
}

export default App
