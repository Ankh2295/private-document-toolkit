# Contributing

Make ordinary document tasks easier without weakening the local-only privacy model.

## Start here

Use Node.js 26 and `npm ci`. Run the checks in the README before opening a pull request. Open an issue before a substantial feature; one well-tested tool or improvement is better than a large collection of partial features.

Useful contribution areas include accessibility, mobile interaction, PDF compatibility, localization, rendering performance, and small workflow improvements.

## Invariants

- Never upload document bytes, filenames, extracted text, or document-derived telemetry. Do not add analytics, remote fonts, CDNs, document APIs, or persistence.
- Source bytes and page references must remain separate. Use immutable history, unique page IDs, and a single atomic import transaction.
- A failed import must preserve the previous workspace. A failed export must leave the source files and workspace available.
- Keep resource budgets explicit. Do not remove bounds to make a difficult sample pass.
- Export must respect the current order, additive rotations, image layout, and selected-page scope. Zero selected pages must never silently become an all-pages export.
- Keep every operation available without dragging or a pointing device.
- Treat unfamiliar PDF/image data as untrusted. Do not run PDF JavaScript, expose active PDF annotations, embed PDFs in frames, or bypass encryption checks.
- Do not describe this page-copying workflow as secure redaction, document sanitization, or preservation of digital signatures.

## Tests and changes

For behavior changes, add a focused regression using generated, original fixtures. Inspect the exported PDF, not merely a success message. Run browser cases that cover the affected flow, followed by the full suite before publishing.

Use `npm run format` for formatting. CI uses the checked-in lockfile. Update dependencies with npm and keep all lockfile URLs public; local registries must not leak into commits. Changes to runtime dependencies must retain their distribution notices.

Build assets in `public/pdf-assets` and `public/THIRD_PARTY_NOTICES.txt` are generated and intentionally ignored. Do not edit them directly.

For documentation screenshots, run the production preview on port 4174, then `node scripts/screenshots.mjs`. The script makes its own original demo PDFs; do not substitute real personal documents.

## Reporting issues

Include browser/version, steps, expected behavior, and whether the problem affects import, preview, or download. Use a minimal synthetic example. Never attach a private document or a browser trace recorded while handling one.

Be respectful and constructive. Contributions use the application's MIT license; third-party code and assets must retain compatible notices and their original licenses.
