# Editor and preview upgrade: plan and checklist

Status words: **Not started**, **Built, awaiting test** (code written, not yet verified on real files),
**Working** (tested on real files), **Partial**, **Not supported**.

## Decisions

- **Viewer:** PDF.js in the browser (Apache-2.0), loaded from `public/pdfjs` and copied from `node_modules` by
  `npm run sync-pdfjs`. The original file is never modified.
- **Export engine:** pypdf, pypdfium2, Pillow and ReportLab on the server, as the overlay tools already work.
  PyMuPDF and Ghostscript stay out (AGPL).
- **Page assembly:** one backend endpoint takes an ordered list of (file, page, rotation) and builds the output.
  Merge, reorder, duplicate, blank pages, insert from another PDF, replace and split all become uses of it.
- **Editing state:** a structured list of operations per page (kept in the browser, undo and redo over that list),
  sent to the server as one export request. Nothing changes the file until export.
- **Coordinates:** stored in PDF points on the page as displayed (after the page's own rotation), independent of zoom.
  The server bakes rotation in first, as the watermark and page-number tools already do.
- **Annotations:** highlight, underline, strikethrough and notes as real PDF annotations. Text, images, shapes,
  freehand and signatures are drawn into the page content on export.
- **Redaction:** permanent, by rendering the redacted pages to images with the redactions burned in. Those pages lose
  their text layer. A test must prove the redacted text is absent from the output.
- **Existing text:** not editable in place. "Cover and replace" is offered and labelled as an overlay.
- **Previews are real:** result previews come from the actual output file. No mock previews.

## Order of work

1. Phase A: preview engine, Delete, Extract and Rotate with thumbnails, real result preview on PDF tools.
2. Phase C: page assembly endpoint, Organize Pages UI, Merge with page thumbnails, Split by selection.
3. Phase D: previews for the remaining tools.
4. Phases B and E: the Edit PDF workspace, undo and redo, export and output validation.
5. Phase F: real-file testing throughout.
6. Then: AI tools, Flatten and Repair PDF, accounts, final hardening (CSP, isolation, Redis).

## Feature checklist

### Phase A: shared preview engine
| Feature | Status |
| --- | --- |
| PDF.js loaded in the browser, same-origin worker | Built, awaiting test |
| Lazy thumbnails, limited concurrent renders, memory released off-screen | Built, awaiting test |
| Page selection grid (click, shift-click range, select all, invert, clear, keyboard) | Built, awaiting test |
| Delete pages: thumbnails, selection, remaining count | Built, awaiting test |
| Extract pages: thumbnails and selection | Built, awaiting test |
| Rotate: thumbnails, rotated preview before applying | Built, awaiting test |
| Preview of the actual result on every PDF result screen | Built, awaiting test |
| Typed page-number fallback when previews are unavailable | Built, awaiting test |
| Page range text helpers, unit tested | Built, awaiting test |

### Phase C: page organisation
Assembly endpoint, drag-and-drop reorder, duplicate, blank pages, insert from another PDF, replace, split by selection,
Merge with page thumbnails: **Not started**.

### Phase D: tool previews
| Tool | Planned preview | Status |
| --- | --- | --- |
| Merge | Thumbnails of every page, reorder, remove pages | Not started |
| Split | Thumbnails, range and page selection, preview of parts | Not started |
| Compress | Before and after sizes, result preview | Partial: sizes shown, no page preview of original |
| PDF to image | Page previews, page choice, image previews | Not started |
| Image to PDF | Reorder, rotate, remove, page size, orientation, margins, layout preview | Partial: reorder and remove, no previews |
| Watermark | Live placement preview | Not started |
| OCR | Page beside recognised text, searchable output preview | Not started |
| Office to PDF | Source details and the actual converted PDF | Partial: result preview from Phase A, no source details |

### Phases B and E: Edit PDF workspace
Viewer (zoom, fit page and width, full screen, virtualised pages), thumbnail sidebar, text boxes, images, highlight,
underline, strikethrough, notes, comments, freehand, arrows, lines, shapes, eraser, signatures, redaction, watermark and
page numbers inside the editor, undo and redo, export with validation: **Not started**.
Editing existing PDF text in place: **Not supported** (overlay replacement only).