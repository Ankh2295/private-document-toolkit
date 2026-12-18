<h1 align="center">Private Document Toolkit</h1>
<p align="center"><strong>Your documents. Your device.</strong></p>
<p align="center">A quiet, local-first workspace for PDFs, photos, and the pages in between.</p>
<p align="center">
  <a href="https://ankh2295.github.io/private-document-toolkit/">Open the toolkit</a> &middot;
  <a href="https://github.com/Ankh2295/private-document-toolkit/actions/workflows/ci.yml">Checks and deployment</a> &middot;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

Merge documents, extract selected pages, rotate and rearrange them, and turn JPG/PNG images into a PDF. **No signup, document upload, analytics, or paid unlocks.** Processing happens in your browser tab.

![The document workspace showing original sample pages, editing controls, and local export options](docs/screenshots/workspace.png)

## What works today

- **Merge PDFs and images** in one workspace; originals on your device are never overwritten.
- **Split and extract:** select the pages you need, choose **Selected pages**, and download a new PDF. Repeat for other groups.
- **Arrange pages:** drag on desktop, or select pages and use the earlier/later buttons on any device.
- **Rotate, duplicate, or remove** individual pages or a selection.
- **Undo and redo** page edits, including imports. Keyboard shortcuts: Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
- **Images to PDF:** original proportions at 96 dpi, A4 portrait, or Letter portrait. Images fit without cropping, and camera EXIF orientation is normalized.
- **Preview locally** with a dedicated PDF worker, lazy thumbnails, and bundled fonts/decoders.
- **Start clean deliberately:** clearing asks for confirmation. Reloading or closing the tab loses the workspace.

Downloads are new PDFs, not in-place edits. There is no automatic cloud save.

## Privacy is an architecture choice

The app has **no document backend**. Source bytes, page references, preview rendering, and PDF creation stay in browser memory. It does not write documents to localStorage, sessionStorage, IndexedDB, cookies, or a service-worker cache.

The browser still downloads the static application and local preview assets from GitHub Pages. GitHub may retain normal website access logs; see [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). The Source links navigate to GitHub only when opened. There are no CDN runtime dependencies or analytics requests.

Downloaded PDFs are saved wherever your browser normally saves downloads. Clearing the workspace releases app references; it is **not secure memory erasure**. Browser extensions, the operating system, and the browser itself are outside this app's control.

## Honest boundaries

This is a **page organizer**, not a full-fidelity PDF editor, sanitizer, or redaction tool.

| Supported boundary      | Details                                                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| File types              | PDF, PNG, JPG/JPEG, checked by content rather than trusting an extension                                                                      |
| Per-file size           | 25 MB                                                                                                                                         |
| Workspace memory budget | 60 MB of retained source bytes, including files kept for Undo                                                                                 |
| Page budget             | 200 pages, including duplicates                                                                                                               |
| One import              | Up to 25 files; a failed batch adds none of its files                                                                                         |
| Images                  | Up to 16 megapixels and 16,000 pixels on either side                                                                                          |
| Image paper sizes       | Original at 96 dpi; A4/Letter portrait with a 24-point margin                                                                                 |
| Passwords/encryption    | Unsupported; use an unlocked copy from a trusted tool                                                                                         |
| PDF fidelity            | Interactive forms, bookmarks, annotations/links, attachments, accessibility tags, and digital signatures may be lost, invalidated, or changed |

Resource limits are safety guards, not paywalls. They are not hard process-memory guarantees: parsing, decoding, rendering, and export need additional memory. Complex or damaged PDFs can still exceed a device's resources or fail. Use smaller batches on mobile.

PDF image content is not necessarily recompressed, so this is not a compression service. OCR, redaction, password removal, signatures, and reliable metadata sanitization are intentionally out of scope. **Keep your original documents**, and inspect exported files before relying on them.

## Run locally

Use **Node.js 26** and npm.

```sh
npm ci
npm run dev
```

Open the printed local URL with the `/private-document-toolkit/` path. The app has no API keys, environment secrets, or server configuration.

For the production build:

```sh
npm run build
npm run preview
```

`predev` and `prebuild` copy PDF.js CMaps, standard fonts, decoder WASM, and their unmodified notices into generated public assets. They also assemble runtime dependency license notices. Generated assets are ignored; the lockfile fixes the source versions.

## Checks

```sh
npm run format:check
npm run lint
npm test
npm run build
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
```

Unit tests exercise real generated PDFs, immutable history, rotations, ordering, encryption rejection, resource bounds, and image paper sizes. Browser tests inspect downloaded PDFs and cover mixed imports, JPEG orientation, keyboard/history flows, drag ordering, mobile layout, accessibility, and runtime request destinations.

CI checks Chromium, Firefox, desktop WebKit, and an iPhone-sized WebKit viewport. Emulation is not a guarantee of compatibility with every physical phone. Current desktop Chrome/Edge, Firefox, and Safari are the intended browser families.

## Small pieces, clear responsibilities

```text
src/lib/types.ts          Source/page model and explicit resource budgets
src/lib/history.ts        Immutable page history and stable group movement
src/lib/documents.ts      Atomic imports and real PDF exports
src/lib/images.ts         Header bounds and camera-orientation normalization
src/lib/previews.ts       Local PDF worker lifecycle and image previews
src/components/           Lazy, cancellable thumbnail UI
src/App.tsx               Accessible workspace and operation coordination
tests/                    Real-browser workflows and downloaded-PDF inspection
scripts/                  Reproducible local assets, notices, and screenshots
```

Pages are references into immutable source bytes. Reordering does not rasterize PDFs. Original sources remain available until clearing, so Undo can restore removed pages. Imports validate into a temporary transaction before appending anything. Export snapshots the current page order and creates one new PDF.

## Deployment

The checked-in workflow builds and validates pull requests with read-only permissions. Successful changes to `main` deploy the verified `dist` artifact through GitHub Pages' OIDC flow. No personal access token or document service is needed.

For your own fork, enable **Settings -> Pages -> GitHub Actions**, and change Vite's `base` if your repository name differs. Do not put document samples containing personal or confidential information in issues, screenshots, traces, or commits.

## License

Original application code and the original demo documents are [MIT licensed](LICENSE). Dependencies, fonts, and decoder binaries retain their own licenses. See [third-party notices](THIRD_PARTY_NOTICES.md) and the generated notices shipped with the live site.
