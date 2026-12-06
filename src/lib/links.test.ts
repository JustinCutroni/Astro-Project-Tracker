import { describe, expect, it } from 'vitest'
import { splitLinks, webUrl } from './links'

describe('splitLinks', () => {
  it('returns plain text unchanged', () => {
    expect(splitLinks('Total integration: 20h')).toEqual([{ text: 'Total integration: 20h' }])
  })

  it('returns nothing for empty text', () => {
    expect(splitLinks('')).toEqual([])
  })

  it('makes the AstroBin link clickable and keeps the text around it', () => {
    expect(splitLinks('For more information, visit AstroBin:\nhttps://app.astrobin.com/i/aei8jy\n')).toEqual([
      { text: 'For more information, visit AstroBin:\n' },
      { text: 'https://app.astrobin.com/i/aei8jy', href: 'https://app.astrobin.com/i/aei8jy' },
      { text: '\n' },
    ])
  })

  it('leaves sentence punctuation out of the link', () => {
    expect(splitLinks('See https://example.com/a.')).toEqual([
      { text: 'See ' },
      { text: 'https://example.com/a', href: 'https://example.com/a' },
      { text: '.' },
    ])
  })

  it('finds several links', () => {
    const links = splitLinks('http://a.com and https://b.com').filter((p) => p.href)
    expect(links.map((p) => p.href)).toEqual(['http://a.com', 'https://b.com'])
  })

  it('never turns other schemes into links', () => {
    expect(splitLinks('javascript:alert(1) data:text/html,x').every((p) => !p.href)).toBe(true)
  })
})

describe('webUrl', () => {
  it('accepts an AstroBin link and trims spaces', () => {
    expect(webUrl('  https://app.astrobin.com/i/aei8jy  ')).toBe('https://app.astrobin.com/i/aei8jy')
  })

  it('returns nothing for empty text', () => {
    expect(webUrl('')).toBeUndefined()
    expect(webUrl('   ')).toBeUndefined()
  })

  it('turns away text that is not a web link', () => {
    expect(webUrl('astrobin.com/i/abc')).toBeUndefined()
    expect(webUrl('not a link')).toBeUndefined()
  })

  it('turns away links that could run script', () => {
    expect(webUrl('javascript:alert(1)')).toBeUndefined()
    expect(webUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined()
  })
})
