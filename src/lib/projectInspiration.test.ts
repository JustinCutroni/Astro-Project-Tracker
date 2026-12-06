import { describe, expect, it } from 'vitest'
import { projectInspiration } from './projectInspiration'

describe('projectInspiration', () => {
  it('is empty when the project has neither field', () => {
    expect(projectInspiration({})).toBe('')
  })

  it('shows old notes as inspiration on projects made before the split', () => {
    expect(projectInspiration({ notes: 'Imported from AstroBin\nTitle: M31' })).toBe(
      'Imported from AstroBin\nTitle: M31',
    )
  })

  it('shows inspiration on its own once notes have moved', () => {
    expect(projectInspiration({ inspiration: 'The Floating Clamshell' })).toBe('The Floating Clamshell')
  })

  it('keeps both when an older app version wrote notes again', () => {
    expect(projectInspiration({ inspiration: 'From AstroBin', notes: 'Written on my phone' })).toBe(
      'From AstroBin\n\nWritten on my phone',
    )
  })

  it('does not repeat notes that match the inspiration', () => {
    expect(projectInspiration({ inspiration: 'Same text', notes: ' Same text ' })).toBe('Same text')
  })

  it('treats whitespace-only fields as empty', () => {
    expect(projectInspiration({ inspiration: '  ', notes: '\n' })).toBe('')
  })
})
