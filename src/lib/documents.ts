import type { PDFImage, PDFPage } from 'pdf-lib'
import { readImage } from './images'
import {
  MAX_FILE_BYTES,
  MAX_PAGES,
  MAX_SESSION_BYTES,
  type ImageLayout,
  type PageRef,
  type Source,
} from './types'

function imageFormat(bytes: Uint8Array): 'png' | 'jpeg' | null {
  if (
    bytes.length >= 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  )
    return 'png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg'
  return null
}

export async function importFiles(
  files: readonly File[],
  retainedBytes: number,
  existingPages: number,
  progress?: (message: string) => void,
): Promise<{ sources: Source[]; pages: PageRef[] }> {
  if (!files.length) throw new Error('Choose a PDF, PNG, or JPG file.')
  if (files.length > 25) throw new Error('Add up to 25 files at a time.')
  if (files.some((file) => file.size > MAX_FILE_BYTES))
    throw new Error('Each file must be 25 MB or smaller. Try a smaller document or image.')
  if (retainedBytes + files.reduce((total, file) => total + file.size, 0) > MAX_SESSION_BYTES)
    throw new Error('The 60 MB workspace memory budget is full. Download your work, then clear it.')
  if (existingPages >= MAX_PAGES) throw new Error('A workspace can contain at most 200 pages.')
  const { PDFDocument, EncryptedPDFError } = await import('pdf-lib')
  const sources: Source[] = []
  const pages: PageRef[] = []
  let totalBytes = retainedBytes
  for (const [index, file] of files.entries()) {
    progress?.(`Reading file ${index + 1} of ${files.length}: ${file.name}`)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const id = crypto.randomUUID()
    let source: Source
    try {
      if (new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
        const document = await PDFDocument.load(bytes, { updateMetadata: false })
        if (document.isEncrypted)
          throw new Error('Password-protected or encrypted PDFs are not supported.')
        const sourcePages = document.getPages()
        if (
          sourcePages.some((page) => {
            const { width, height } = page.getSize()
            return (
              !Number.isFinite(width + height) ||
              Math.min(width, height) <= 0 ||
              Math.max(width, height) > 14400
            )
          })
        )
          throw new Error('This PDF contains an unsupported page size.')
        if (!sourcePages.length) throw new Error('This PDF has no pages.')
        source = { id, name: file.name, kind: 'pdf', pageCount: sourcePages.length, bytes }
      } else {
        const format = imageFormat(bytes)
        if (!format) throw new Error('Use PDF, PNG, or JPG files. This file type is not supported.')
        const image = await readImage(bytes, format)
        if (image.bytes.length > MAX_FILE_BYTES)
          throw new Error('After correcting image orientation, this image exceeds the 25 MB limit.')
        source = { id, name: file.name, kind: 'image', ...image }
      }
    } catch (error) {
      const message =
        error instanceof EncryptedPDFError
          ? 'Password-protected or encrypted PDFs are not supported. Unlock a copy in a trusted tool first.'
          : error instanceof Error
            ? error.message
            : 'The file could not be read.'
      throw new Error(`${file.name}: ${message}`, { cause: error })
    }
    const count = source.kind === 'pdf' ? source.pageCount : 1
    if (existingPages + pages.length + count > MAX_PAGES)
      throw new Error('A workspace can contain at most 200 pages. Split large documents first.')
    totalBytes += source.bytes.length
    if (totalBytes > MAX_SESSION_BYTES)
      throw new Error('The 60 MB workspace budget was exceeded after preparing images.')
    sources.push(source)
    for (let sourcePage = 0; sourcePage < count; sourcePage++) {
      pages.push({ id: crypto.randomUUID(), sourceId: id, sourcePage, rotation: 0 })
    }
  }
  return { sources, pages }
}

export function imageGeometry(width: number, height: number, layout: ImageLayout) {
  const [pageWidth, pageHeight] =
    layout === 'a4'
      ? [595.28, 841.89]
      : layout === 'letter'
        ? [612, 792]
        : [width * 0.75, height * 0.75]
  const margin = layout === 'original' ? 0 : 24
  const scale = Math.min((pageWidth - margin * 2) / width, (pageHeight - margin * 2) / height)
  return {
    pageWidth,
    pageHeight,
    width: width * scale,
    height: height * scale,
    x: (pageWidth - width * scale) / 2,
    y: (pageHeight - height * scale) / 2,
  }
}

export async function exportPdf(
  pages: readonly PageRef[],
  sources: ReadonlyMap<string, Source>,
  layout: ImageLayout,
): Promise<Uint8Array> {
  if (!pages.length) throw new Error('Choose at least one page to download.')
  if (pages.length > MAX_PAGES) throw new Error('An export can contain at most 200 pages.')
  const { PDFDocument, PDFPage, degrees } = await import('pdf-lib')
  const output = await PDFDocument.create()
  output.setCreator('Private Document Toolkit')
  output.setProducer('Private Document Toolkit - processed locally')
  const copiedSources = new Map<string, Map<number, PDFPage>>()
  const images = new Map<string, PDFImage>()
  for (const reference of pages) {
    const source = sources.get(reference.sourceId)
    if (!source) throw new Error('An original file is missing. Import it again before exporting.')
    let page
    if (source.kind === 'pdf') {
      let templates = copiedSources.get(source.id)
      if (!templates) {
        const original = await PDFDocument.load(source.bytes, { updateMetadata: false })
        const indices = [
          ...new Set(
            pages.filter((entry) => entry.sourceId === source.id).map((entry) => entry.sourcePage),
          ),
        ]
        if (
          indices.some(
            (index) => !Number.isInteger(index) || index < 0 || index >= original.getPageCount(),
          )
        )
          throw new Error('A page reference is no longer valid.')
        const copied = await output.copyPages(original, indices)
        templates = new Map(indices.map((index, position) => [index, copied[position]]))
        copiedSources.set(source.id, templates)
      }
      const template = templates.get(reference.sourcePage)
      if (!template) throw new Error('A page reference is no longer valid.')
      // Share copied resources, but keep each page's rotation dictionary independent.
      const node = template.node.clone()
      page = output.addPage(PDFPage.of(node, output.context.register(node), output))
    } else {
      let image = images.get(source.id)
      if (!image) {
        image = await (source.format === 'png'
          ? output.embedPng(source.bytes)
          : output.embedJpg(source.bytes))
        images.set(source.id, image)
      }
      const geometry = imageGeometry(source.width, source.height, layout)
      page = output.addPage([geometry.pageWidth, geometry.pageHeight])
      page.drawImage(image, geometry)
    }
    page.setRotation(degrees((((page.getRotation().angle + reference.rotation) % 360) + 360) % 360))
  }
  return output.save()
}

export function downloadName(input: string) {
  const name =
    input
      .trim()
      .replace(/\.pdf$/i, '')
      .replace(/[\p{Cc}<>:"/\\|?*]/gu, '_')
      .replace(/[. ]+$/g, '')
      .slice(0, 80) || 'my-document'
  return `${/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ? `document-${name}` : name}.pdf`
}
