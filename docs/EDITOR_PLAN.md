# Editor and preview upgrade: plan and checklist

Status words: **Not started**, **Built, awaiting test** (code written, not yet verified on real files),
**Working** (tested on real files), **Partial**, **Not supported**.

## Decisions

- **Viewer for files you add:** PDF.js in the browser (Apache-2.0), loaded from `public/pdfjs` and copied from
  `node_modules` by `npm run sync-pdfjs`. The original file is never modified.
- **Previews of results:** the server draws the pages, serves the images or reads the text, and the browser shows plain
  images and text. Browser extensions such as ad blockers and download managers can block a PDF fetched by the page, so
  the page never fetches a whole result PDF just to preview it.
- **Live option previews:** the preview runs the real tool code on one page and returns a PNG, so it cannot disagree
  with the result.
- **Export engine:** pypdf, pypdfium2, Pillow and ReportLab on the server. PyMuPDF and Ghostscript stay out (AGPL).
- **Page assembly:** one backend endpoint (`assemble-pdf`) takes an ordered list of pages and blank pages. Merge,
  Organize, duplicate, blank pages, insert from another PDF and split-by-selection are uses of it.
- **Editing state:** a structured list of operations, kept in the browser, with undo and redo over that list
  (`lib/history.ts`), sent to the server as one export request. Nothing changes the file until export.
- **Coordinates:** PDF points on the page as displayed (after the page's own rotation), independent of zoom.
  The server bakes rotation in first, as the watermark and page-number tools already do.
- **Annotations:** highlight, underline, strikethrough and notes as real PDF annotations. Text, images, shapes,
  freehand and signatures are drawn into the page content on export.
- **Redaction:** permanent, by rendering redacted pages to images with the redactions burned in. A test must prove the
  redacted text is absent from the output.
- **Existing text:** not editable in place. "Cover and replace" is offered and labelled as an overlay.
- **Previews are real:** no mock previews. A schematic is never presented as the result.

## Order of work

1. Preview engine and page picking. Done.
2. Page assembly, Merge by page, visual Split, Organize pages. Done.
3. Result previews and live option previews. Done.
4. OCR beside the page, Office source details. Done.
5. Edit PDF workspace, in steps (below).
6. Then: AI tools, Flatten and Repair PDF, accounts, final hardening (CSP, isolation, Redis).

### Edit PDF workspace steps

| Step | Scope | Status |
| --- | --- | --- |
| B1 | Viewer: zoom, fit width and fit page, page navigation, full screen, thumbnail sidebar, virtualised pages | Working |
| B2 | Editing state with undo and redo, the export request, output validation | Working |
| B3 | Text boxes (size, colour, bold, italic, underline, alignment), line, arrow, rectangle, ellipse, freehand, eraser for your own marks, move and resize | Built, awaiting test |
| B4 | Insert and place images, signatures (draw, type, upload) | Not started |
| B5 | Real annotations: highlight, underline, strikethrough, sticky notes and comments | Not started |
| B6 | Redaction, password protection and removal inside the editor, watermark and page numbers inside the editor | Not started |

## Feature checklist

### Preview engine and page selection
| Feature | Status |
| --- | --- |
| PDF.js loaded in the browser, same-origin worker | Working |
| Lazy thumbnails, limited concurrent renders, memory released off-screen | Working |
| Page selection grid (click, shift-click range, select all, invert, clear, keyboard) | Working |
| Delete, Extract, Rotate with thumbnails, selection and rotated preview | Working |
| Typed page-number fallback when previews are unavailable | Built, awaiting test |
| Preview of the document you just added, on every single-PDF tool | Working |
| Preview of the actual PDF result (server-drawn thumbnails) | Working |
| Preview of the actual image results, including images inside a ZIP | Working |

### Page organisation
| Feature | Status |
| --- | --- |
| Assemble endpoint (ordered pages from several files, per-page rotation, blank pages) | Working |
| Merge with page thumbnails, drag and drop and arrow reordering, remove, rotate, add files | Working |
| Split with "cut here" thumbnails, typed ranges colouring pages, every page | Working |
| Organize pages: select, rotate left and right, duplicate, delete, earlier and later, move to position | Working |
| Organize pages: insert blank pages (A4, Letter, matching), drag and drop of single pages and groups | Working |
| Organize pages: undo and redo (buttons, Ctrl+Z, Ctrl+Y) | Working |
| Insert pages from another PDF (add the file, select its pages, move them) | Working |
| Replace pages | Partial: done by moving the new page in and deleting the old one, with no single button |
| Extract selected pages | Working (Extract pages tool) |
| Split using selected page ranges | Working (Split tool) |

### Tool previews
| Tool | Preview | Status |
| --- | --- | --- |
| Merge, Split, Delete, Extract, Rotate | Page thumbnails and result strip | Working |
| Compress | Original and compressed sizes drawn to scale, result page strip | Working |
| PDF to image | Visual page picker, generated images shown | Working |
| Image tools (compress, resize, crop, convert) | The actual output images | Working |
| Watermark | Live preview of a real page, any page | Working |
| Page numbers | Live preview with the real number, any page | Working |
| Image to PDF | Reorder, rotate, remove, page size, orientation, margins, layout preview of any image | Working |
| OCR and Image to text | The page or image beside the recognised text, with Copy | Working |
| Reorder, Unlock, Metadata | Source strip and result strip | Working |
| Protect | Source strip. No result preview, because the output is encrypted | Working (by design) |
| Office to PDF | Facts read from the source file, then the pages of the actual converted PDF | Working |
| Office to PDF | A visual preview of the source document | Not supported: it can't be drawn in the browser without an inaccurate imitation |

### Edit PDF workspace
Viewer (zoom, fit page and width, full screen, virtualised pages), thumbnail sidebar, text boxes, images, highlight,
underline, strikethrough, notes, comments, freehand, arrows, lines, shapes, eraser, signatures, redaction, watermark and
page numbers inside the editor, undo and redo, export with validation: **Not started** (see the steps above).
Editing existing PDF text in place: **Not supported** (overlay replacement only).