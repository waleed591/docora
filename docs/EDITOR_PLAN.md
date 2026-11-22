# Editor and preview upgrade: plan and checklist

Status words: **Not started**, **Built, awaiting test** (code written, not yet verified on real files),
**Working** (tested on real files), **Partial**, **Not supported**.

## Decisions

- **Viewer for files you add:** PDF.js in the browser (Apache-2.0), loaded from `public/pdfjs` and copied from
  `node_modules` by `npm run sync-pdfjs`. The original file is never modified.
- **Previews of results:** the server draws the pages or serves the images (pypdfium2, Pillow) and the browser shows
  small images. Browser extensions such as ad blockers and download managers can block a PDF fetched by the page, so
  the page never fetches the whole PDF just to preview it.
- **Live option previews:** the preview runs the real tool code on one page and returns a PNG, so it cannot disagree
  with the result.
- **Export engine:** pypdf, pypdfium2, Pillow and ReportLab on the server. PyMuPDF and Ghostscript stay out (AGPL).
- **Page assembly:** one backend endpoint (`assemble-pdf`) takes an ordered list of (file, page, rotation). Merge,
  reorder, duplicate, blank pages, insert from another PDF, replace and split all become uses of it.
- **Editing state:** a structured list of operations per page, kept in the browser, with undo and redo over that list,
  sent to the server as one export request. Nothing changes the file until export.
- **Coordinates:** PDF points on the page as displayed (after the page's own rotation), independent of zoom.
- **Annotations:** highlight, underline, strikethrough and notes as real PDF annotations. Text, images, shapes,
  freehand and signatures are drawn into the page content on export.
- **Redaction:** permanent, by rendering redacted pages to images with the redactions burned in. A test must prove the
  redacted text is absent from the output.
- **Existing text:** not editable in place. "Cover and replace" is offered and labelled as an overlay.
- **Previews are real:** no mock previews. A schematic is never presented as the result.

## Order of work

1. Phase A: preview engine, page picker for Delete, Extract and Rotate. Done.
2. Page assembly, Merge by page and visual Split. Done.
3. Result previews and live option previews (this stage).
4. Next: Image to PDF layout, OCR beside the page, Office source details, the Organize Pages tool.
5. Phases B and E: the Edit PDF workspace, undo and redo, export and output validation.
6. Phase F: real-file testing throughout.
7. Then: AI tools, Flatten and Repair PDF, accounts, final hardening (CSP, isolation, Redis).

## Feature checklist

### Preview engine and page selection
| Feature | Status |
| --- | --- |
| PDF.js loaded in the browser, same-origin worker | Working |
| Lazy thumbnails, limited concurrent renders, memory released off-screen | Working |
| Page selection grid (click, shift-click range, select all, invert, clear, keyboard) | Working |
| Delete, Extract, Rotate with thumbnails, selection and rotated preview | Working |
| Typed page-number fallback when previews are unavailable | Built, awaiting test (the fallback itself) |
| Preview of the document you just added, on every single-PDF tool | Working |
| Preview of the actual PDF result (server-drawn thumbnails) | Working |

### Page organisation
| Feature | Status |
| --- | --- |
| Assemble endpoint (ordered pages from several files, per-page rotation) | Working |
| Merge with page thumbnails, drag and drop and arrow reordering, remove, rotate, add files | Working |
| Split with "cut here" thumbnails, typed ranges colouring pages, every page | Working |
| Duplicate pages, insert blank pages, insert from another PDF, replace pages, Organize Pages tool | Not started |

### Tool previews
| Tool | Preview | Status |
| --- | --- | --- |
| Merge, Split, Delete, Extract, Rotate | Page thumbnails and result strip | Working |
| Compress | Original and compressed sizes drawn to scale, result page strip | Built, awaiting test |
| PDF to image | Visual page picker, generated images shown | Built, awaiting test |
| Image tools (compress, resize, crop, convert) | The actual output images | Built, awaiting test |
| Watermark | Live preview of a real page, any page | Built, awaiting test |
| Page numbers | Live preview with the real number, any page | Built, awaiting test |
| Reorder, Protect, Unlock, Metadata, OCR | Source strip and result strip (Protect: none, output is encrypted) | Working (source strip), Built (result strip for these) |
| Image to PDF | Layout options and layout preview | Partial: reorder and remove only |
| OCR | Page beside recognised text, searchable output preview | Partial: result strip only |
| Office to PDF | Source details and the actual converted PDF | Partial: converted PDF strip only |

### Edit PDF workspace
Viewer (zoom, fit page and width, full screen, virtualised pages), thumbnail sidebar, text boxes, images, highlight,
underline, strikethrough, notes, comments, freehand, arrows, lines, shapes, eraser, signatures, redaction, watermark and
page numbers inside the editor, undo and redo, export with validation: **Not started**.
Editing existing PDF text in place: **Not supported** (overlay replacement only).