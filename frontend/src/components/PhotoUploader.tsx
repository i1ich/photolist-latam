import { useRef, useState } from 'react'
import { SITES } from '../sites'
import type { SiteCode } from '../sites'
import { CameraIcon, ImageIcon } from './icons'

interface Props {
  site: SiteCode
  onSiteChange: (site: SiteCode) => void
  onPhotoSelected: (file: File) => void
}

export default function PhotoUploader({ site, onSiteChange, onPhotoSelected }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Without the reset, picking the same file again fires no change event.
    e.target.value = ''
    if (file) onPhotoSelected(file)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    // Files that are not images go through too: the user gets an explanation instead of silence.
    const file = e.dataTransfer.files?.[0]
    if (file) onPhotoSelected(file)
  }

  return (
    <section
      className={`card uploader${dragOver ? ' is-drag-over' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false) }}
      onDrop={handleDrop}
    >
      <span className="uploader-icon"><CameraIcon size={32} /></span>
      <h1>¿Cuánto vale lo que querés vender?</h1>
      <p className="muted">Sacale una foto: reconocemos el artículo y te llevamos a sus precios en MercadoLibre.</p>

      <label className="site-field">
        <span>País</span>
        <select value={site} onChange={e => onSiteChange(e.target.value as SiteCode)}>
          {SITES.map(s => <option key={s.code} value={s.code}>{s.country}</option>)}
        </select>
      </label>

      <div className="actions">
        {/* `capture` opens the camera and hides the gallery, so each source needs its own input. */}
        <button type="button" className="btn btn-primary touch-only" onClick={() => cameraRef.current?.click()}>
          <CameraIcon /> Sacar foto
        </button>
        <button type="button" className="btn btn-gallery" onClick={() => galleryRef.current?.click()}>
          <ImageIcon /> Elegir imagen
        </button>
      </div>
      <p className="muted small mouse-only">También podés arrastrar la imagen hasta acá.</p>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={handleChange} data-testid="camera-input" />
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={handleChange} data-testid="gallery-input" />
    </section>
  )
}
