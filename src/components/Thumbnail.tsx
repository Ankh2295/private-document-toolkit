import { useEffect, useRef, useState } from 'react'
import type { PreviewManager } from '../lib/previews'
import type { ImageLayout, PageRef, Source } from '../lib/types'

export function Thumbnail({
  source,
  page,
  layout,
  manager,
}: {
  source: Source
  page: PageRef
  layout: ImageLayout
  manager: PreviewManager
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'waiting' | 'ready' | 'error'>('waiting')
  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setState('waiting')
        void manager.render(source, page, layout, element, controller.signal).then(
          () => {
            if (!controller.signal.aborted) setState('ready')
          },
          (error: unknown) => {
            if (
              !controller.signal.aborted &&
              !(
                error instanceof Error &&
                ['RenderingCancelledException', 'AbortError'].includes(error.name)
              )
            ) {
              console.warn('A page preview could not be rendered.', error)
              setState('error')
            }
          },
        )
      },
      { rootMargin: '220px' },
    )
    observer.observe(element)
    return () => {
      controller.abort()
      observer.disconnect()
    }
  }, [source, page, layout, manager])
  return (
    <div className="thumbnail">
      <canvas
        ref={canvas}
        data-ready={state === 'ready'}
        aria-label={`Preview of ${source.name}, original page ${page.sourcePage + 1}`}
        role="img"
      />
      {state !== 'ready' && (
        <span className={state === 'error' ? 'preview-message error-text' : 'preview-message'}>
          {state === 'error'
            ? 'Preview unavailable. This page may use unsupported PDF features.'
            : 'Preparing preview...'}
        </span>
      )}
    </div>
  )
}
