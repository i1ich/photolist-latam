import { ERROR_TEXT } from '../api/errors'
import type { ErrorKind } from '../api/errors'
import { AlertIcon } from './icons'

interface Props {
  kind: ErrorKind
  headingRef: React.Ref<HTMLHeadingElement>
  onRetry: () => void
  onReset: () => void
}

export default function ErrorPanel({ kind, headingRef, onRetry, onReset }: Props) {
  const { title, hint, canRetry } = ERROR_TEXT[kind]
  return (
    <div className="panel">
      <h1 ref={headingRef} tabIndex={-1} className="error-title"><AlertIcon /> {title}</h1>
      <p className="muted">{hint}</p>
      <div className="actions">
        {canRetry && <button type="button" className="btn btn-primary" onClick={onRetry}>Reintentar</button>}
        <button type="button" className={`btn ${canRetry ? 'btn-secondary' : 'btn-primary'}`} onClick={onReset}>
          Elegir otra foto
        </button>
      </div>
    </div>
  )
}
