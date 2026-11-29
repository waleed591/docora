# Editor and preview upgrade: plan and checklist

Status words: **Not started**, **Built, awaiting test** (code written and, where it has a backend, automatically tested,
but not yet confirmed in the browser on real files), **Working** (tested, and confirmed on real files), **Partial**,
**Not supported**.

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
- **Editing state:** a structured list of objects kept in the browser, with undo and redo over that list
  (`lib/history.ts`), sent to the server as one export request. Nothing changes the file until export. Typing and
  slider drags are one undo step, and an eraser sweep is one undo step.
- **Coordinates:** PDF points on the page as displayed (after the page's own rotation), independent of zoom. The server
  turns the page upright before drawing, as the watermark and page-number tools do. The editor and the server share the
  same constants for line height, baseline, underline and arrow-head geometry, so what you see is what is saved.
- **Stacking:** drawings and images go on a page first, in the order they were made, and text boxes go on top. The editor
  draws them the same way.
- **Images and signatures:** an image the editor holds stays in the browser until you save. Only the images actually
  placed are then sent through the normal checked upload route, and the edit request names them. A signature is an
  ordinary image (drawn, typed or uploaded), and is not a certified digital signature.
- **Annotations (planned):** highlight, underline, strikethrough and notes as real PDF annotations. Text, images, shapes,
  freehand and signatures are drawn into the page content on export.
- **Redaction (planned):** permanent, by rendering redacted pages to images with the redactions burned in. A test must
  prove the redacted text is absent from the output.
- **Existing text and images:** not editable in place. "Cover and replace" is the only option offered, labelled as an
  overlay.
- **Previews are real:** no mock previews. A schematic is never presented as the result.

## Order of work

1. Preview engine and page picking. Done.
2. Page assembly, Merge by page, visual Split, Organize pages. Done.
3. Result previews and live option previews. Done.
4. OCR beside the page, Office source details. Done.
5. Edit PDF workspace, in steps (below). B1 to B3 are done, B4 is built.
6. Then: AI tools, Flatten and Repair PDF, accounts, final hardening (CSP, isolation, Redis).

### Edit PDF workspace steps

| Step | Scope | Status |
| --- | --- | --- |
| B1 | Viewer: zoom, fit width and fit page, page navigation, full screen, thumbnail sidebar, virtualised pages | Working |
| B2 | Editing state with undo and redo, the export request, output validation | Working |
| B3 | Text styling (size, colour, bold, italic, underline, alignment), line, arrow, rectangle, ellipse, freehand, eraser for your own marks, move and resize | Working |
| B4 | Images (insert, move, resize, rotate, crop in the panel) and signatures (draw, type, upload) | Built, awaiting test. The server side has automated tests (position, rotation direction, transparency, crop, JPEG embedding, limits). The on-screen behaviour has not been confirmed in the browser |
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
| Page organisation inside the Edit PDF workspace | Not built: Organize pages is a separate tool |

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

### Edit PDF workspace: viewer
| Feature | Status |
| --- | --- |
| Render the PDF in the browser, accurate pages, multiple pages | Working |
| Zoom in and out (buttons, presets, Ctrl+wheel), keeping your place | Working |
| Fit width and fit page | Working |
| Page navigation (previous, next, type a page number) | Working |
| Full-screen mode | Working |
| Thumbnail sidebar that follows your position | Working |
| Only pages near the screen are drawn (large documents stay light) | Working |
| Responsive layout | Partial: the sidebar hides on narrow screens and the panel stacks below. Touch use is untested |

### Edit PDF workspace: text
| Feature | Status |
| --- | --- |
| Add text anywhere on any page | Working |
| Move a text box (drag, arrow keys) and delete it | Working |
| Font size, colour | Working |
| Bold, italic, underline | Working |
| Alignment (left, centre, right) | Working |
| Resize a text box | Partial: its size follows the font size. There is no drag handle |
| Font family | Not supported yet: Helvetica only |
| Characters outside Latin letters, numbers and common symbols | Not supported: Saving is switched off with a message until they are removed |
| Edit text that is already in the PDF | Not supported: added text is an overlay, and the panel says so |

### Edit PDF workspace: drawing and images
| Feature | Status |
| --- | --- |
| Line, arrow, rectangle, ellipse (fill optional), Shift for straight angles and squares | Working |
| Freehand pen | Working |
| Move shapes, resize lines and boxes with handles, restyle (colour, thickness, fill) | Working |
| Eraser for marks you added (click, or sweep several as one undo step) | Working |
| Insert an image (PNG, JPG, WebP) and place it with a click | Built, awaiting test |
| Move, resize (corner handles, keep proportions, Shift toggles), delete an image | Built, awaiting test |
| Rotate an image (handle, slider, 90 degree buttons, Shift snaps to 15 degrees) | Built, awaiting test |
| Crop an image | Partial: typed percentages from each edge, no drag-to-crop box. Built, awaiting test |
| Transparency kept for PNG and WebP, photos kept as JPEG, about 300 DPI at the placed size | Built, awaiting test |
| Replace or edit an image that is already in the PDF | Not supported |
| Flip, opacity, shadows | Not supported |

### Edit PDF workspace: annotations, security and signing
| Feature | Status |
| --- | --- |
| Highlight, underline, strikethrough | Not started (B5) |
| Sticky notes and comments | Not started (B5) |
| Signature by drawing | Built, awaiting test |
| Signature by typing (four styles) | Built, awaiting test |
| Signature by uploading an image, with optional white-background removal | Built, awaiting test |
| Reuse a signature made earlier in the session | Built, awaiting test |
| A certified digital signature | Not supported: a signature here is a picture |
| Redaction | Not started (B6) |
| Password protection, and removal with the password | Working as separate tools (Protect, Unlock). Not inside the editor yet (B6) |
| Watermark and page numbers | Working as separate tools with live previews. Not inside the editor yet (B6) |

### Edit PDF workspace: export and reliability
| Feature | Status |
| --- | --- |
| Generate a valid downloadable PDF | Working |
| Original content preserved: only the pages you edited are touched | Working |
| Edits preserved (text, shapes, drawings; images once confirmed) | Working for text, shapes and drawings. Images: built, awaiting test |
| Output checked before download is offered (opens, page count, edited pages draw) | Working |
| A failed check fails the job and never offers a download | Working (tested) |
| Undo and redo (buttons, Ctrl+Z, Ctrl+Y) | Working |
| A warning before leaving the page with unsaved edits | Working |
| Real progress and a clear error when saving fails | Working |
| Cancel a save | Partial: "Stop waiting" stops the page waiting, but the job keeps running on the server |
| The original document is unchanged until export | Working (saving always makes a new copy) |