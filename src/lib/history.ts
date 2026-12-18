import type { PageRef } from './types'

export type History = Readonly<{
  past: readonly (readonly PageRef[])[]
  present: readonly PageRef[]
  future: readonly (readonly PageRef[])[]
}>

export function createHistory(pages: readonly PageRef[] = []): History {
  return { past: [], present: [...pages], future: [] }
}

export function changePages(history: History, pages: readonly PageRef[]): History {
  if (
    pages.length === history.present.length &&
    pages.every((page, index) => page === history.present[index])
  ) {
    return history
  }
  return { past: [...history.past, history.present].slice(-40), present: [...pages], future: [] }
}

export function undo(history: History): History {
  const previous = history.past.at(-1)
  return previous
    ? {
        past: history.past.slice(0, -1),
        present: previous,
        future: [history.present, ...history.future],
      }
    : history
}

export function redo(history: History): History {
  const next = history.future[0]
  return next
    ? {
        past: [...history.past, history.present],
        present: next,
        future: history.future.slice(1),
      }
    : history
}

export function moveSelected(
  pages: readonly PageRef[],
  selection: ReadonlySet<string>,
  direction: -1 | 1,
): PageRef[] {
  const result = [...pages]
  const start = direction === -1 ? 1 : pages.length - 2
  for (let index = start; index >= 0 && index < pages.length; index -= direction) {
    const neighbor = index + direction
    if (
      result[neighbor] &&
      selection.has(result[index].id) &&
      !selection.has(result[neighbor].id)
    ) {
      ;[result[index], result[neighbor]] = [result[neighbor], result[index]]
    }
  }
  return result
}
