import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const destination = new URL('public/pdf-assets/', root)
await mkdir(destination, { recursive: true })
for (const directory of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(
    fileURLToPath(new URL(`node_modules/pdfjs-dist/${directory}/`, root)),
    fileURLToPath(new URL(`${directory}/`, destination)),
    { recursive: true },
  )
}
await cp(new URL('node_modules/pdfjs-dist/LICENSE', root), new URL('LICENSE', destination))

const lock = JSON.parse(await readFile(new URL('package-lock.json', root), 'utf8'))
const notices = [
  'PRIVATE DOCUMENT TOOLKIT - THIRD-PARTY NOTICES\n\nUnmodified dependency licenses. Node-only optional native canvas packages are not shipped to browsers.\n',
]
for (const [path, metadata] of Object.entries(lock.packages)) {
  if (!path || metadata.dev || path.includes('@napi-rs/')) continue
  const directory = new URL(`${path}/`, root)
  const licenses = (await readdir(directory, { withFileTypes: true })).filter(
    (entry) => entry.isFile() && /^(licen[cs]e|notice|copying)/i.test(entry.name),
  )
  if (!licenses.length) throw new Error(`Missing license notice for ${path}`)
  notices.push(`\n${'='.repeat(72)}\n${path.replace('node_modules/', '')} ${metadata.version}\n`)
  for (const license of licenses) {
    notices.push(
      `\n--- ${license.name} ---\n${await readFile(new URL(license.name, directory), 'utf8')}\n`,
    )
  }
}
await writeFile(new URL('public/THIRD_PARTY_NOTICES.txt', root), notices.join(''), 'utf8')
