# Third-party notices

The MIT license in this repository covers original application code, not every dependency or bundled asset.

The build distributes unmodified dependencies from `package-lock.json`. `scripts/copy-pdf-assets.mjs` assembles their original license texts into `THIRD_PARTY_NOTICES.txt` in the deployed site. PDF.js asset directories also retain their included license files, and `pdf-assets/LICENSE` contains PDF.js's Apache 2.0 license.

Main application dependencies:

| Dependency                  | Upstream license                         |
| --------------------------- | ---------------------------------------- |
| React, React DOM, Scheduler | MIT                                      |
| pdf-lib and its helpers     | MIT; individual bundled notices retained |
| PDF.js                      | Apache-2.0                               |
| Lucide icons                | ISC, with included asset notices         |

PDF.js bundles additional font and decoder assets with their own notices. These include the Foxit and Liberation standard fonts, OpenJPEG, JBIG2/PDFium components, QCMS, and QuickJS. Liberation's included notice uses GPLv2 with a font exception; it does not relicense this application's original code. All accompanying asset notices are copied unchanged.

Upstream projects and source:

- [PDF.js release source](https://github.com/mozilla/pdf.js)
- [Liberation font sources](https://github.com/liberationfonts/liberation-fonts)
- [pdf-lib](https://github.com/Hopding/pdf-lib)
- [React](https://github.com/facebook/react)
- [Lucide](https://github.com/lucide-icons/lucide)

Node-only optional native canvas packages are not shipped to browsers. Development and test tools are installed as dependencies, not included in the deployed application.
