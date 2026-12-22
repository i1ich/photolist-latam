import { useEffect, useState } from 'react'
import type { Stage } from '../api/photolist'
import { CheckIcon } from './icons'

const SLOW_AFTER_MS = 10_000

const STEPS: { stage: Stage; label: string }[] = [
  { stage: 'uploading', label: 'Subiendo la foto' },
  { stage: 'identifying', label: 'Reconociendo el artículo' },
]

interface Props {
  stage: Stage
  onCancel: () => void
}

/** Shows only stages that really happen; the API reports no percentage, so none is invented. */
export default function AnalysisProgress({ stage, onCancel }: Props) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  const current = STEPS.findIndex(s => s.stage === stage)
  return (
    <div className="panel">
      <ol className="steps">
        {STEPS.map((step, i) => (
          <li
            key={step.stage}
            className={i < current ? 'is-done' : i === current ? 'is-current' : ''}
            aria-current={i === current ? 'step' : undefined}
          >
            <span className="step-mark">{i < current && <CheckIcon size={14} />}</span>
            {step.label}
          </li>
        ))}
      </ol>
      {slow && <p className="muted small">Está tardando más de lo normal. Seguimos en eso…</p>}
      <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancelar</button>
    </div>
  )
}
