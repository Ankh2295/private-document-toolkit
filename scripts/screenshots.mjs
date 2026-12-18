import { chromium } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const directory = new URL('../docs/screenshots/', import.meta.url)
await mkdir(directory, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
    deviceScaleFactor: 1,
  })
  await page.goto(process.env.SCREENSHOT_URL ?? 'http://127.0.0.1:4174/private-document-toolkit/')
  await page.screenshot({ path: fileURLToPath(new URL('welcome.png', directory)), fullPage: true })
  const document = await PDFDocument.create()
  for (const [heading, subtitle] of [
    ['A little time away.', 'THE WEEKEND COLLECTION'],
    ['Make room for good things.', 'IDEAS WORTH KEEPING'],
    ['A plan, not a pile.', 'ONE PAGE AT A TIME'],
  ]) {
    const sheet = document.addPage([420, 560])
    sheet.drawRectangle({ width: 420, height: 560, color: rgb(0.96, 0.96, 0.92) })
    sheet.drawRectangle({ x: 27, y: 242, width: 366, height: 184, color: rgb(0.22, 0.4, 0.32) })
    sheet.drawText(subtitle, { x: 30, y: 488, size: 10, color: rgb(0.27, 0.4, 0.31) })
    sheet.drawText(heading, { x: 30, y: 451, size: 22, color: rgb(0.15, 0.29, 0.22) })
    sheet.drawText('A fresh start. A clear view.', {
      x: 30,
      y: 209,
      size: 12,
      color: rgb(0.3, 0.4, 0.3),
    })
    for (let index = 0; index < 5; index++) {
      sheet.drawLine({
        start: { x: 30, y: 177 - index * 24 },
        end: { x: index === 4 ? 260 : 385, y: 177 - index * 24 },
        thickness: 1,
        color: rgb(0.8, 0.84, 0.77),
      })
    }
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'weekend-collection.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await document.save()),
  })
  await page.locator('canvas[data-ready=true]').nth(2).waitFor()
  await page.getByRole('checkbox', { name: 'Select page 2', exact: true }).check()
  await page.screenshot({
    path: fileURLToPath(new URL('workspace.png', directory)),
    fullPage: true,
  })
} finally {
  await browser.close()
}
