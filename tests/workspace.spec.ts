import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PDFDocument, rgb } from 'pdf-lib'
import { readFile } from 'node:fs/promises'

async function samplePdf() {
  const document = await PDFDocument.create()
  for (const [width, height] of [
    [200, 300],
    [240, 340],
  ]) {
    const page = document.addPage([width, height])
    page.drawRectangle({ width, height, color: rgb(0.13, 0.42, 0.36) })
    page.drawText(`Original page ${width}`, {
      x: 15,
      y: height - 35,
      size: 15,
      color: rgb(1, 1, 1),
    })
  }
  return {
    name: 'weekend-plans.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await document.save()),
  }
}

const cards = '[data-testid="page-card"]'

test('recovers from an atomic invalid import and previews real PDF pages', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Your documents. Your device.' })).toBeVisible()
  await page
    .locator('input[type=file]')
    .setInputFiles([
      await samplePdf(),
      { name: 'not-a-document.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF') },
    ])
  await expect(page.getByRole('alert')).toContainText('not-a-document.pdf')
  await expect(page.locator(cards)).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles(await samplePdf())
  await expect(page.locator(cards)).toHaveCount(2)
  await expect(page.locator('canvas[data-ready=true]')).toHaveCount(2)
  expect(errors).toEqual([])
})

test('combines images and PDFs and exports selected pages in edited order', async ({ page }) => {
  await page.goto('./')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 120
    canvas.height = 80
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e5b576'
    context.fillRect(0, 0, 120, 80)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page
    .locator('input[type=file]')
    .setInputFiles([
      await samplePdf(),
      { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') },
    ])
  await expect(page.locator(cards)).toHaveCount(3)
  await page.getByRole('checkbox', { name: 'Select page 1', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Select page 3', exact: true }).check()
  await page.getByRole('button', { name: 'Move selected earlier' }).click()
  await page.getByRole('button', { name: 'Rotate selected clockwise' }).click()
  await page.getByLabel('Image page size').selectOption('a4')
  await page.getByRole('radio', { name: /Selected pages/ }).check()
  await page.getByLabel('File name').fill('summer / bundle.pdf')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
  ])
  // WebKit on Linux replaces spaces in suggested download names with underscores.
  expect(download.suggestedFilename().replaceAll(' ', '_')).toBe('summer___bundle.pdf')
  const path = await download.path()
  expect(path).toBeTruthy()
  const output = await PDFDocument.load(await readFile(path!))
  expect(output.getPageCount()).toBe(2)
  expect(output.getPages().map((entry) => entry.getRotation().angle)).toEqual([90, 90])
  expect(output.getPages().map((entry) => entry.getWidth())).toEqual([200, 595.28])
  await expect(page.getByRole('status')).toContainText('Downloaded')
})

test('supports keyboard editing, history, and deliberate clearing', async ({ page }) => {
  await page.goto('./')
  await page.locator('input[type=file]').setInputFiles(await samplePdf())
  const first = page.getByRole('checkbox', { name: 'Select page 1', exact: true })
  await first.focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Duplicate selected' }).click()
  await expect(page.locator(cards)).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(page.locator(cards)).toHaveCount(2)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator(cards)).toHaveCount(3)
  await page.getByRole('button', { name: 'Remove selected' }).click()
  await expect(page.locator(cards)).toHaveCount(2)
  await page.getByRole('button', { name: 'Clear workspace' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Keep working' }).click()
  await expect(page.locator(cards)).toHaveCount(2)
  await page.getByRole('button', { name: 'Clear workspace' }).click()
  await page.getByRole('button', { name: 'Clear all files' }).click()
  await expect(page.locator(cards)).toHaveCount(0)
  await expect.poll(() => page.workers().length).toBe(0)
  await page.locator('input[type=file]').setInputFiles(await samplePdf())
  await expect(page.locator(cards)).toHaveCount(2)
  await page.locator(cards).first().scrollIntoViewIfNeeded()
  await expect(page.locator('canvas[data-ready=true]')).toHaveCount(2)
  await page.getByRole('button', { name: 'Clear workspace' }).click()
  await page.getByRole('button', { name: 'Clear all files' }).click()
  await expect(page.locator(cards)).toHaveCount(0)
  await page.reload()
  await expect(page.locator(cards)).toHaveCount(0)
})

test('corrects JPEG camera orientation before building image pages', async ({ page }) => {
  await page.goto('./')
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    canvas.getContext('2d')!.fillRect(0, 0, 40, 20)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  })
  const jpeg = Buffer.from(encoded, 'base64')
  const exif = Buffer.from([
    255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0,
    0, 6, 0, 0, 0, 0, 0, 0, 0,
  ])
  await page.locator('input[type=file]').setInputFiles({
    name: 'camera-photo.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]),
  })
  await expect(page.locator(cards)).toHaveCount(1)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
  ])
  const document = await PDFDocument.load(await readFile((await download.path())!))
  expect(document.getPage(0).getSize()).toEqual({ width: 15, height: 30 })
})

test('merges separate PDFs and supports drag reordering without losing page contents', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Touch users have the tested selection-and-arrow controls.')
  await page.goto('./')
  const second = await PDFDocument.create()
  second.addPage([500, 600]).drawText('A separate document', { x: 20, y: 500 })
  await page.locator('input[type=file]').setInputFiles([
    await samplePdf(),
    {
      name: 'another.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await second.save()),
    },
  ])
  await expect(page.locator(cards)).toHaveCount(3)
  await expect(page.locator('canvas[data-ready=true]')).toHaveCount(3)
  expect(page.workers()).toHaveLength(1)
  const handle = page.getByRole('button', { name: /^Drag page 1\./ })
  await handle.hover()
  const start = (await handle.boundingBox())!
  const end = (await page.locator(cards).last().boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 })
  await page.mouse.move(end.x + end.width / 2 + 1, end.y + end.height / 2)
  await page.mouse.up()
  await expect(page.locator(cards).first()).toContainText('Original 2')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
  ])
  const result = await PDFDocument.load(await readFile((await download.path())!))
  expect(result.getPages().map((entry) => entry.getWidth())).toEqual([240, 500, 200])
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator(cards).first()).toContainText('Original 1')
})

test('has no external runtime requests, persistent document storage, or accessibility violations', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('./')
  await page.locator('input[type=file]').setInputFiles(await samplePdf())
  await expect(page.locator('canvas[data-ready=true]')).toHaveCount(2)
  expect(
    requests.filter(
      (url) => /^https?:/.test(url) && new URL(url).origin !== 'http://127.0.0.1:4173',
    ),
  ).toEqual([])
  expect(
    await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })),
  ).toEqual({ local: 0, session: 0 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  const accessibility = await new AxeBuilder({ page }).analyze()
  expect(accessibility.violations).toEqual([])
})
