import { describe, expect, it } from 'vitest'
import { changePages, createHistory, redo, undo, moveSelected } from './history'
import type { PageRef } from './types'

const pages: PageRef[] = ['a', 'b', 'c', 'd'].map((id, index) => ({
  id,
  sourceId: 'source',
  sourcePage: index,
  rotation: 0,
}))

describe('workspace history', () => {
  it('restores a removed page without mutating its earlier snapshot', () => {
    const original = createHistory(pages)
    const removed = changePages(
      original,
      pages.filter((page) => page.id !== 'b'),
    )
    expect(removed.present.map((page) => page.id)).toEqual(['a', 'c', 'd'])
    expect(undo(removed).present).toEqual(pages)
    expect(original.present).toHaveLength(4)
    expect(redo(undo(removed)).present).toEqual(removed.present)
  })

  it('discards the redo branch after a new edit', () => {
    const changed = changePages(createHistory(pages), pages.slice(1))
    const branched = changePages(undo(changed), pages.slice(0, 2))
    expect(redo(branched)).toBe(branched)
  })

  it('moves a selected group while preserving its internal order and handles boundaries', () => {
    expect(moveSelected(pages, new Set(['b', 'c']), -1).map((page) => page.id)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ])
    expect(moveSelected(pages, new Set(['a', 'c']), 1).map((page) => page.id)).toEqual([
      'b',
      'a',
      'd',
      'c',
    ])
    expect(moveSelected(pages, new Set(['a', 'b']), -1)).toEqual(pages)
  })
})
