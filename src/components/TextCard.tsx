import { splitLinks } from '../lib/links'

// A titled card showing pasted text exactly as written (line breaks kept),
// with any web links made clickable.
export function TextCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="muted" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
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
