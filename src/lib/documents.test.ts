import { PDFDocument, PDFName, PDFRawStream, degrees } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { exportPdf, importFiles } from './documents'
import type { Source } from './types'

async function fixture() {
  const pdf = await PDFDocument.create()
  pdf.addPage([210, 310]).setRotation(degrees(90))
  pdf.addPage([420, 520])
  return new File([Uint8Array.from(await pdf.save())], 'sample.pdf', { type: 'application/pdf' })
}

describe('document transactions', () => {
  it('shares copied image resources while giving duplicate pages independent rotations', async () => {
    const original = await PDFDocument.create()
    const image = await original.embedPng(
      Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
        ),
        (character) => character.charCodeAt(0),
      ),
    )
    for (let index = 0; index < 2; index++)
      original.addPage([200, 300]).drawImage(image, { x: 0, y: 0, width: 200, height: 300 })
    const imported = await importFiles(
      [new File([Uint8Array.from(await original.save())], 'shared-image.pdf')],
      0,
      0,
    )
    const output = await exportPdf(
      [
        imported.pages[0],
        { ...imported.pages[0], id: 'duplicate', rotation: 90 },
        { ...imported.pages[1], rotation: 180 },
      ],
      new Map(imported.sources.map((source) => [source.id, source])),
      'original',
    )
    const result = await PDFDocument.load(output)
    const imageCount = (document: PDFDocument) =>
      document.context
        .enumerateIndirectObjects()
        .filter(
          ([, object]) =>
            object instanceof PDFRawStream &&
            object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
        ).length
    expect(imageCount(result)).toBe(imageCount(original))
    expect(result.getPages().map((page) => page.getRotation().angle)).toEqual([0, 90, 180])
  })

  it('exports selected source pages in workspace order with additive rotations', async () => {
    const result = await importFiles([await fixture()], 0, 0)
    const [first, second] = result.pages
    const output = await exportPdf(
      [
        { ...second, rotation: 180 },
        { ...first, rotation: 90 },
      ],
      new Map(result.sources.map((source) => [source.id, source])),
      'original',
    )
    const pages = (await PDFDocument.load(output)).getPages()
    expect(pages.map((page) => page.getWidth())).toEqual([420, 210])
    expect(pages.map((page) => page.getRotation().angle)).toEqual([180, 180])
  })

  it('rejects unsupported input without changing the existing source collection', async () => {
    await expect(
      importFiles([await fixture(), new File(['hello'], 'notes.pdf')], 0, 0),
    ).rejects.toThrow(/PDF|PNG|JPG/)
  })

  it('rejects encrypted PDFs rather than attempting an unsafe bypass', async () => {
    const pdf = await PDFDocument.create()
    pdf.addPage()
    pdf.context.trailerInfo.Encrypt = pdf.context.register(
      pdf.context.obj({
        Filter: PDFName.of('Standard'),
        V: 1,
        R: 2,
        Length: 40,
      }),
    )
    const file = new File([Uint8Array.from(await pdf.save())], 'locked.pdf')
    await expect(importFiles([file], 0, 0)).rejects.toThrow(/password|encrypted/i)
  })

  it('rejects an oversized session before reading another file', async () => {
    await expect(importFiles([await fixture()], 60 * 1024 * 1024, 0)).rejects.toThrow(/60 MB/)
    await expect(importFiles([await fixture()], 0, 200)).rejects.toThrow(/200 pages/)
  })

  it('rejects a PDF whose own page count exceeds the workspace budget', async () => {
    const pdf = await PDFDocument.create()
    for (let index = 0; index < 201; index++) pdf.addPage([100, 100])
    const file = new File([Uint8Array.from(await pdf.save())], 'too-many-pages.pdf')
    await expect(importFiles([file], 0, 0)).rejects.toThrow(/200 pages/)
  })

  it('rejects an image decompression bomb before asking the browser to decode it', async () => {
    const bytes = new Uint8Array(24)
    bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
    const view = new DataView(bytes.buffer)
    view.setUint32(16, 5000)
    view.setUint32(20, 4000)
    await expect(importFiles([new File([bytes], 'huge.png')], 0, 0)).rejects.toThrow(
      /16 megapixels/,
    )
  })

  it('fits an image onto the selected paper size without treating it as an uploaded PDF', async () => {
    const source: Source = {
      id: 'image',
      name: 'pixel.png',
      kind: 'image',
      format: 'png',
      width: 1,
      height: 1,
      bytes: Uint8Array.from(
        atob(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
        ),
        (character) => character.charCodeAt(0),
      ),
    }
    const pages = [{ id: 'page', sourceId: source.id, sourcePage: 0, rotation: 0 }]
    const output = await exportPdf(pages, new Map([[source.id, source]]), 'letter')
    expect((await PDFDocument.load(output)).getPage(0).getSize()).toEqual({
      width: 612,
      height: 792,
    })
  })
})
