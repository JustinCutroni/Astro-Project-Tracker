// Splits text into plain pieces and web links, so pasted text (e.g. from
// AstroBin) can show its links as clickable without rendering any HTML. Only
// http and https links are recognised, so a link can never run script.
export interface TextPiece {
  text: string
  href?: string
}

const URL_RE = /https?:\/\/[^\s<>"]+/gi
// Punctuation that usually ends the sentence rather than the link.
const TRAILING_PUNCTUATION_RE = /[.,;:!?)\]}'"]+$/

export function splitLinks(text: string): TextPiece[] {
  const pieces: TextPiece[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index
    const url = match[0].replace(TRAILING_PUNCTUATION_RE, '')
    if (start > last) pieces.push({ text: text.slice(last, start) })
    pieces.push({ text: url, href: url })
    last = start + url.length
  }
  if (last < text.length) pieces.push({ text: text.slice(last) })
  return pieces
}
