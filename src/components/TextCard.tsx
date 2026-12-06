import { splitLinks } from '../lib/links'

// A titled card showing pasted text exactly as written (line breaks kept),
// with any web links made clickable. Long text scrolls inside the card
// instead of stretching the page; the scroll area takes keyboard focus so
// it can be scrolled without a mouse.
export function TextCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="muted text-card-body" tabIndex={0} role="region" aria-label={title}>
        {splitLinks(text).map((piece, i) =>
          piece.href ? (
            <a key={i} href={piece.href} target="_blank" rel="noopener noreferrer">
              {piece.text}
            </a>
          ) : (
            piece.text
          ),
        )}
      </div>
    </div>
  )
}
