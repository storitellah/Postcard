# Testing

Postcard Frame is verified two ways: an automated headless-browser suite run against the real app, and a manual checklist.

## Automated test report — v3.0.0 (Postcard Frame: printing, metadata, layouts, screen fit)

Run: 2026-11-26 · Chromium (Playwright, headless) · desktop at eight screen sizes and iPhone emulation

`test/features.print-metadata.test.js` (57 checks):

- Name, credit, Ko-fi link with logo and Install app button
- A photo with Exif (incl. GPS and Orientation 6), XMP and IPTC (`test/fixtures/meta-portrait.jpg`) keeps all three in exported JPG, PNG and PDF; orientation is 1 and pixel size matches the export; ImageMagick confirms the result independently; the real Download button, the "Keep photo metadata" switch, project files and autosave are covered
- Printing with `window.print` replaced by a recorder: SELPHY postcard paper at 300 ppi with bleed past every edge, two runs (fronts then backs), Epson at 720 ppi, copies, true-size placement on larger paper, A4 sheets at 600 ppi, the test page, Ctrl+P
- The 6 new front layouts in both orientations and the 4 new back layouts render and differ
- No scrolling with every panel, tab and dialog open at 1512×860 (14-inch MacBook Pro), 2560×1300 (27-inch iMac), 1280×712, 1366×657, 1440×790, 1536×730, 1920×969 and 2560×1291
- Phone: no page scroll, Print dialog fits, Share to printer app sends full-resolution JPEGs with metadata, A4 resolution capped for phone memory

**Results:** v3.0 **57/57**, v2.0 redesign **27/27**, EXIF/QR **15/15**, presets **11/11**, print/postmark/tone **11/11**, core pipeline **8/8** — **129/129, no console errors.**

The tests change files in `samples/`; run `git checkout -- samples/` afterwards.

## Automated test report — v2.0.0 (redesign, on-card editing, new layouts)

Run: 2026-11-15 · Chromium (Playwright, headless) · desktop 1440×900 and iPhone 13 emulation

`test/features.wysiwyg.test.js` drives the real UI with mouse and touch input:

- Layout gallery renders all 15 front layouts as live previews of the current card, and a click applies one
- Double-click on card text opens the on-card editor; typing updates the card (front title, back heading)
- Dragging a back element snaps to the card centre; Ctrl+D duplicates it
- All 11 back layouts and all 15 front layouts render for print
- Phone: tab bar, bottom sheets keep the card visible, tapping a tab again closes it, swipe flips the card, no horizontal overflow
- Autosave restores cards and photos after a reload
- Regression checks for the bugs fixed in 2.0 (diptych control, swipe, undo-after-delete, photo drag clamp, placeholder text in exports, empty QR box, contact-sheet pagination, true-size printing)

**Results:** v2.0 redesign **27/27**, EXIF/QR **15/15** (now also checks the libraries load lazily), presets **11/11**, print/postmark/tone **11/11**, core pipeline **8/8** — **72/72, no console errors.**

Run them with the Playwright that is installed globally (or `npm i playwright`):

```bash
for f in test/*.test.js; do node "$f"; done
```

## Automated test report — v1.4.0 (expanded preset & template engine)

Run: 2026-08-18 · Chromium (Playwright, headless) · viewport 1440×900

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | Front registry: 6 archetypes + custom, valid schema | ✅ PASS | id/name/category/thumbnailSvg present |
| 2 | Back registry: 5 archetypes, valid schema | ✅ PASS | |
| 3 | All 6+1 front presets apply & render | ✅ PASS | non-blank output for each |
| 4 | Split Diptych draws two panes split by a divider | ✅ PASS | left/right differ, centre is border gap |
| 5 | All 5 back presets apply & render | ✅ PASS | ≥4 elements each |
| 6 | Vintage Airmail border draws red + blue chevrons | ✅ PASS | |
| 7 | Field Note EXIF table renders | ✅ PASS | |
| 8 | Legacy project normalises (layout→style) & renders | ✅ PASS | backward compatible |
| 9 | `.postcard` preserves front style + diptych + back preset | ✅ PASS | round-trip via a File |
| 10 | Showcase samples regenerated | ✅ PASS | diptych front, airmail back |
| 11 | No console errors | ✅ PASS | |

**11/11 passed.** Full regression re-run after these changes: v1.2 EXIF/QR **14/14**, v1.3 print/postmark/tone **11/11**, core pipeline **8/8** — **44/44 total, no console errors.**

## Automated test report — v1.3.0 (print guides, postmark/stamp, crop & tone, .postcard)

Run: 2026-08-18 · Chromium (Playwright, headless) · viewport 1440×900

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | Guides never appear in exports | ✅ PASS | guides-on vs guides-off export bytes identical |
| 2 | Aspect crop letterboxes (XPan 65:24) | ✅ PASS | border bands top/bottom, photo centre |
| 3 | B&W look renders near-grayscale | ✅ PASS | 100% of sampled pixels neutral |
| 4 | Warm tint warms channels (R>B) | ✅ PASS | |
| 5 | `adjustFilter` builds a grayscale filter | ✅ PASS | |
| 6 | Postmark element created via toggle | ✅ PASS | |
| 7 | Postmark renders coloured ink strokes | ✅ PASS | faded-red arcs + cancellation |
| 8 | Vintage stamp draws a perforated frame | ✅ PASS | |
| 9 | `.postcard` restore keeps crop + adjust + postmark | ✅ PASS | round-trip via a File |
| 10 | Showcase samples regenerated | ✅ PASS | postmark back + B&W panoramic front |
| 11 | No console errors | ✅ PASS | |

**11/11 passed.** Re-ran the v1.2.0 EXIF/QR suite (14/14) and the core-pipeline regression (8/8) after these changes — all green.

## Automated test report — v1.2.0 (EXIF & QR features)

Run: 2026-08-17 · Chromium (Playwright, headless) · viewport 1440×900

EXIF tests import a JPEG with a hand-built, spec-valid EXIF/TIFF APP1 segment through the real upload pipeline; QR tests assert node-qrcode is used and inspect rendered pixels.

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | Vendored exifr loaded | ✅ PASS | `window.exifr` present |
| 2 | Vendored node-qrcode loaded (sync `create`) | ✅ PASS | |
| 3 | EXIF camera parsed | ✅ PASS | `FUJIFILM X-T5` |
| 4 | EXIF lens parsed | ✅ PASS | `XF35mmF1.4 R` |
| 5 | EXIF settings composed | ✅ PASS | `35mm · ƒ/1.4 · 1/500s · ISO 200` |
| 6 | EXIF date formatted | ✅ PASS | `15 Mar 2026` |
| 7 | `meta.camera` seeded from EXIF | ✅ PASS | |
| 8 | `{camera}`/`{settings}` token replacement | ✅ PASS | |
| 9 | `{title}`/`{photographer}`/`{lens}` replacement | ✅ PASS | |
| 10 | QR uses node-qrcode matrix (long URL encodes) | ✅ PASS | version 41, 89-char URL |
| 11 | QR renders dark modules on back | ✅ PASS | |
| 12 | QR dark colour customisable | ✅ PASS | tinted pixels detected |
| 13 | Token chips render (6) and insert via UI click | ✅ PASS | |
| 14 | Tokens safe when a card has no EXIF | ✅ PASS | returns empty, no crash |

**Feature suite: 14/14 passed, no console errors.**

### Regression (core pipeline, re-run after the changes)

| Check | Result |
| --- | --- |
| Demo project loads 3 postcards | ✅ PASS |
| JPG 300 DPI export (2007 px, DPI header) | ✅ PASS |
| Print-ready PDF valid, 6 pages | ✅ PASS |
| JSON backup/restore round-trip (incl. new `exif` field) | ✅ PASS |
| Dark theme toggle | ✅ PASS |
| QR toggle shows controls + adds element | ✅ PASS |
| No console errors | ✅ PASS |

**Regression: 8/8 passed.**

## Automated test report — v1.1.0

Run: 2026-07-18 · Chromium (Playwright, headless) · viewports 1440×900 and 390×844

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | App loads | ✅ PASS | title present, shell rendered |
| 2 | Demo project loads 3 postcards | ✅ PASS | |
| 3 | Image store / aspect ratios intact | ✅ PASS | 3:2 source stays 1.500 |
| 4 | Back view renders | ✅ PASS | |
| 5 | JPG export carries 300 DPI JFIF header | ✅ PASS | 2007×1407 px, ~409 KB |
| 6 | JPG export dimensions match 300 DPI + bleed + marks | ✅ PASS | |
| 7 | Back JPG export | ✅ PASS | |
| 8 | PNG export carries 300 DPI pHYs chunk | ✅ PASS | |
| 9 | PDF structure valid (`%PDF-` … `%%EOF`) | ✅ PASS | ~1.5 MB, embedded 300 DPI JPEG |
| 10 | Multi-page PDF (3 cards × front+back = 6 pages) | ✅ PASS | |
| 11 | Duplex A4 imposed sheet PDF | ✅ PASS | mirrored backs |
| 12 | Letter imposed sheet PDF | ✅ PASS | |
| 13 | Contact sheet PDF | ✅ PASS | |
| 14 | QR encoder emits valid matrix (finders, v2) | ✅ PASS | |
| 15 | Batch ZIP archive valid signature | ✅ PASS | |
| 16 | JSON backup → restore round-trip | ✅ PASS | cards, design and images survive |
| 17 | Front layout preset applies | ✅ PASS | |
| 18 | Undo restores previous layout | ✅ PASS | |
| 19 | Redo re-applies | ✅ PASS | |
| 20 | Side-by-side & print-sheet preview modes | ✅ PASS | |
| 21 | Duplicate & delete postcards | ✅ PASS | |
| 22 | Dark theme toggles | ✅ PASS | |
| 23 | Duplex preview renders front + mirrored back sheets | ✅ PASS | |
| 24 | Mobile layout (inspector becomes bottom sheet) | ✅ PASS | 390×844 |
| 25 | Custom text element added & selected (v1.1) | ✅ PASS | editor opens, delete label |
| 26 | Element colour control (v1.1) | ✅ PASS | |
| 27 | Arrow-key nudge of selected element (v1.1) | ✅ PASS | x 0.300 → 0.304 |
| 28 | Custom text element deleted (v1.1) | ✅ PASS | |
| 29 | **No console errors across the whole run** | ✅ PASS | |

**29 / 29 passed.** The suite drives the real UI (clicks, tabs, theme toggle) and calls the export engine directly through `window.PostcardPress` test hooks; the sample files in [`samples/`](samples/) are the untouched output of this run.

## Sample exports (produced by the suite)

| File | What it shows |
| --- | --- |
| `samples/sample-front.jpg` | 300 DPI front, bleed + crop marks, gallery layout, credit bottom-right |
| `samples/sample-back.jpg` | 300 DPI classic back: caption, story, credit, ©, divider, stamp, address, location |
| `samples/sample-postcards.pdf` | Multi-page print-ready PDF, one card per page, vector crop marks |
| `samples/sample-duplex-a4.pdf` | A4 imposition, alternating front/back pages, backs mirrored for long-edge duplex |
| `samples/sample-contact-sheet.pdf` | A4 contact sheet with numbered thumbnails |

## Manual checklist

Functional
- [x] Single photo upload (creates a postcard, preserves aspect ratio)
- [x] Batch upload (each photo becomes a card inheriting the current design)
- [x] Front designer: all 7 layout presets, border width/colour/extra-bottom, fill/fit, drag position, zoom, rotate, reset
- [x] Border engine: even border on all four sides, outside the photo, never crops or distorts
- [x] Caption/title editors (front, back and Card tab stay in sync)
- [x] Credit placement: bottom left / bottom right / centre / back / hidden; all formats incl. custom
- [x] Back designer: all 7 presets; drag, resize, edit, hide every element; QR toggle
- [x] JPG / PNG / PDF export — front only, back only, both; current card and all cards
- [x] Batch export → ZIP; naming patterns incl. custom tokens
- [x] Duplex preview: long/short edge, A4/Letter, alignment guide, test print page
- [x] A4 and Letter sheet layouts with crop marks
- [x] Print preview via browser print dialog
- [x] Backup (JSON download) and restore; autosave restore on reload
- [x] Undo / redo across design edits
- [x] Design presets save / apply / delete

Interface
- [x] Desktop (3-panel workspace), tablet (narrower panels), mobile (drawer + bottom-sheet)
- [x] Light and dark Liquid Glass themes, incl. system preference default
- [x] Swipe front/back, pinch zoom, touch drag on mobile
- [x] Keyboard shortcuts and focus states; reduced-motion and high-contrast media queries

Quality
- [x] No console errors
- [x] No distorted images in any fit/fill/rotate combination
- [x] No cropped text at print size (safe-margin guide + wrapped text rendering)

## Running the suite yourself

The suite is intentionally not vendored into the app (it needs Node + Playwright):

```bash
npm i playwright-core           # plus a Chromium binary
node test.js                    # serves the folder on :8899 and drives the app
```

The app exposes its engine at `window.PostcardPress` (also `window.PostcardFrame`) (render, export, PDF/ZIP builders, project I/O), so any test runner can drive it without private APIs.
