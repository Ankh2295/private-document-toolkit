import type { PDFDocumentLoadingTask, PDFWorker } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { imageGeometry } from './documents'
import type { ImageLayout, PageRef, Source } from './types'

export class PreviewManager {
  private documents = new Map<string, PDFDocumentLoadingTask>()
  private generation = 0
  private worker: PDFWorker | undefined

  clear() {
    this.generation++
    const worker = this.worker
    this.worker = undefined
    const pending = [...this.documents.values()].map((task) => task.destroy())
    this.documents.clear()
    void Promise.allSettled(pending)
      .then((results) => {
        for (const result of results) {
          if (result.status === 'rejected')
            console.warn('A PDF preview could not release all resources.', result.reason)
        }
        worker?.destroy()
      })
      .catch((error: unknown) => {
        console.warn('The PDF preview worker could not be released.', error)
      })
  }

  async render(
    source: Source,
    reference: PageRef,
    layout: ImageLayout,
    canvas: HTMLCanvasElement,
    signal: AbortSignal,
  ) {
    if (source.kind === 'image') {
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(source.bytes)], { type: `image/${source.format}` }),
      )
      try {
        if (signal.aborted) return
        const geometry = imageGeometry(source.width, source.height, layout)
        const swapped = reference.rotation % 180 !== 0
        const width = swapped ? geometry.pageHeight : geometry.pageWidth
        const height = swapped ? geometry.pageWidth : geometry.pageHeight
        const scale = Math.min(300 / width, 380 / height)
        canvas.width = Math.max(1, Math.round(width * scale))
        canvas.height = Math.max(1, Math.round(height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas previews are not available in this browser.')
        context.scale(scale, scale)
        context.translate(width / 2, height / 2)
        context.rotate((reference.rotation * Math.PI) / 180)
        context.translate(-geometry.pageWidth / 2, -geometry.pageHeight / 2)
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, geometry.pageWidth, geometry.pageHeight)
        context.drawImage(bitmap, geometry.x, geometry.y, geometry.width, geometry.height)
      } finally {
        bitmap.close()
      }
      return
    }
    const generation = this.generation
    const library = await import('pdfjs-dist')
    if (signal.aborted || generation !== this.generation) return
    library.GlobalWorkerOptions.workerSrc = workerUrl
    let task = this.documents.get(source.id)
    if (!task) {
      const base = `${import.meta.env.BASE_URL}pdf-assets/`
      this.worker ??= new library.PDFWorker()
      task = library.getDocument({
        worker: this.worker,
        data: source.bytes.slice(),
        cMapUrl: `${base}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${base}standard_fonts/`,
        wasmUrl: `${base}wasm/`,
        enableXfa: false,
      })
      this.documents.set(source.id, task)
    }
    const document = await task.promise
    if (signal.aborted) return
    const page = await document.getPage(reference.sourcePage + 1)
    if (signal.aborted) return
    const rotation = (page.rotate + reference.rotation) % 360
    const original = page.getViewport({ scale: 1, rotation })
    const scale = Math.min(300 / original.width, 380 / original.height)
    const viewport = page.getViewport({ scale, rotation })
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    const rendering = page.render({ canvas, viewport })
    const cancel = () => rendering.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try {
      await rendering.promise
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  }
}
