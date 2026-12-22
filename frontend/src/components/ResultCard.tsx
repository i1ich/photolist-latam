import type { AnalyzeResult, Listing } from '../api/photolist'
import { countryName } from '../sites'
import { ExternalIcon } from './icons'

const LOW_CONFIDENCE = 0.7

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

interface Props {
  result: AnalyzeResult
  headingRef: React.Ref<HTMLHeadingElement>
  onReset: () => void
}

function fmt(n: number) {
  return n.toLocaleString('es-AR')
}

export default function ResultCard({ result, headingRef, onReset }: Props) {
  const { item, market } = result
  const country = countryName(market.site)
  const unsure = item.confidence < LOW_CONFIDENCE
  const details = [item.brand, item.category].filter(Boolean).join(' · ')

  return (
    <div className="panel">
      <div>
        <h1 ref={headingRef} tabIndex={-1}>{item.name}</h1>
        {details && <p className="muted">{details}</p>}
        <span className={`badge ${unsure ? 'badge-warn' : 'badge-ok'}`}>
          {Math.round(item.confidence * 100)}% de confianza
        </span>
        {unsure && <p className="muted small">No estamos del todo seguros: revisá que sea tu artículo.</p>}
      </div>

      {/* Prices and listings stay empty until the MercadoLibre app is certified (see README). */}
      {market.priceMax > 0 && (
        <dl className="prices">
          <div className="price-main"><dt>Precio mediano</dt><dd>{market.currency} {fmt(market.priceMedian)}</dd></div>
          <div><dt>Mínimo</dt><dd>{market.currency} {fmt(market.priceMin)}</dd></div>
          <div><dt>Máximo</dt><dd>{market.currency} {fmt(market.priceMax)}</dd></div>
        </dl>
      )}

      {market.searchUrl ? (
        <a className="btn btn-market" href={market.searchUrl} target="_blank" rel="noopener noreferrer">
          <span>
            Ver precios en MercadoLibre {country}
            <span className="visually-hidden"> (abre en una pestaña nueva)</span>
          </span>
          <ExternalIcon />
        </a>
      ) : (
        <p className="muted">No encontramos publicaciones en MercadoLibre {country}.</p>
      )}

      {market.topListings.length > 0 && (
        <section>
          <h2>Publicaciones similares</h2>
          <ul className="listings">
            {market.topListings.map(listing => <ListingRow key={listing.url} listing={listing} />)}
          </ul>
        </section>
      )}

      <button type="button" className="btn btn-secondary" onClick={onReset}>Analizar otra foto</button>
    </div>
  )
}

function ListingRow({ listing }: { listing: Listing }) {
  const condition = CONDITION_LABEL[listing.condition]
  return (
    <li>
      <a href={listing.url} target="_blank" rel="noopener noreferrer">
        {listing.thumbnail && <img src={listing.thumbnail} alt="" loading="lazy" />}
        <span className="listing-text">
          <span className="listing-title">{listing.title}</span>
          <strong>{listing.currency} {fmt(listing.price)}</strong>
          {condition && <span className="muted small"> · {condition}</span>}
        </span>
      </a>
    </li>
  )
}
