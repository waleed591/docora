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
  same constants for line height, baseline, underline, arrow-head and annotation geometry, so what you see is what is
  saved.
- **Order of operations on save:** watermark and page numbers first, then drawings and images in the order they were
  made, then text boxes, then annotations, then redaction, then the integrity checks, and finally password encryption.
  Encryption is last because an encrypted file can't be inspected, and redaction is after everything else so it covers
  everything on the page.
- **Images and signatures:** an image the editor holds stays in the browser until you save. Only the images actually
  placed are then sent through the normal checked upload route, and the edit request names them. A signature is an
  ordinary image (drawn, typed or uploaded), and is not a certified digital signature.
- **Annotations:** highlight, underline, strikethrough and sticky notes are saved as real PDF annotations (`Highlight`,
  `Underline`, `StrikeOut`, `Text`) with appearance streams, so other viewers show them as annotations. Highlights use
  the multiply blend so the text stays readable. Text, images, shapes, freehand and signatures are drawn into the page
  content on export. Markup snaps to lines of text on unrotated pages.
- **Redaction:** permanent, by rendering redacted pages to images (200 DPI) with the redactions burned in, then rebuilding
  those pages from the image alone. It runs last among the edits, so it covers everything else on the page. Bookmarks,
  document properties and links between pages are not carried over. The server fails the save if a redacted page still
  has text or annotations, and tests prove the redacted text is absent from every object in the file. Search-based
  redaction only finds areas in the browser. What it finds becomes ordinary redaction areas, so nothing about the
  server's guarantee changes.
- **Password on save:** AES-256, applied after all checks. The server then reopens the file and confirms it is encrypted,
  that an empty password doesn't open it, and that the password does.
- **Existing text and images:** not editable in place. "Cover and replace" is the only option offered, labelled as an
  overlay.
- **Previews are real:** no mock previews. A schematic is never presented as the result.

## Order of work

1. Preview engine and page picking. Done.
2. Page assembly, Merge by page, visual Split, Organize pages. Done.
3. Result previews and live option previews. Done.
4. OCR beside the page, Office source details. Done.
5. Edit PDF workspace, B1 to B6. Done.
6. Next: AI tools, Flatten and Repair PDF, accounts, final hardening (CSP, isolation, Redis).

### Edit PDF workspace steps

| Step | Scope | Status |
| --- | --- | --- |
| B1 | Viewer: zoom, fit width and fit page, page navigation, full screen, thumbnail sidebar, virtualised pages | Working |
| B2 | Editing state with undo and redo, the export request, output validation | Working |
| B3 | Text styling, line, arrow, rectangle, ellipse, freehand, eraser for your own marks, move and resize | Working |
| B4 | Images (insert, move, resize, rotate, crop in the panel) and signatures (draw, type, upload) | Working |
| B5 | Real annotations: highlight, underline, strikethrough, sticky notes and comments | Working |
| B6 | Redaction, search-based redaction, watermark and page numbers, password on save | Working |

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
| Characters outside Latin letters, numbers and common symbols | Not supported: saving is switched off with a message until they are removed |
| Edit text that is already in the PDF | Not supported: added text is an overlay, and the panel says so |

### Edit PDF workspace: drawing and images
| Feature | Status |
| --- | --- |
| Line, arrow, rectangle, ellipse (fill optional), Shift for straight angles and squares | Working |
| Freehand pen | Working |
| Move shapes, resize lines and boxes with handles, restyle (colour, thickness, fill) | Working |
| Eraser for marks you added (click, or sweep several as one undo step) | Working |
| Insert an image (PNG, JPG, WebP) and place it with a click | Working |
| Move, resize (corner handles, keep proportions, Shift toggles), delete an image | Working |
| Rotate an image (handle, slider, 90 degree buttons, Shift snaps to 15 degrees) | Working |
| Crop an image | Partial: typed percentages from each edge, no drag-to-crop box |
| Transparency kept for PNG and WebP, photos kept as JPEG, about 300 DPI at the placed size | Working |
| Replace or edit an image that is already in the PDF | Not supported |
| Flip, opacity, shadows | Not supported |

### Edit PDF workspace: annotations and signing
| Feature | Status |
| --- | --- |
| Highlight, underline, strikethrough as real PDF annotations, snapping to lines of text | Working |
| Markup over a scan, a picture or a turned page (marks the box you drag) | Working |
| Comment on a highlight, underline or strikethrough | Working |
| Sticky notes (place, type the comment, move) | Working |
| Eraser and Delete for annotations | Working |
| Existing links and annotations in the PDF are kept | Working |
| Pop-up notes, replies, squiggly underline | Not supported |
| Move a highlight, underline or strikethrough | Not supported: delete it and mark again, as in other viewers |
| Signature by drawing, typing (four styles) or uploading, with optional white-background removal | Working |
| Reuse a signature made earlier in the session | Working |
| A certified digital signature | Not supported: a signature here is a picture |

### Edit PDF workspace: redaction, stamps and protection
| Feature | Status |
| --- | --- |
| Redaction: drag a black box, snapping to lines of text or exactly the box you drag | Working |
| Redaction: confirmation before saving, listing the pages and what will happen | Working |
| Redaction: the covered text is absent from the saved file, checked by the server before download | Working |
| Redaction: selecting and deleting areas, eraser, undo and redo | Working |
| Redaction: move an area | Not supported: delete it and draw it again |
| Redaction by searching for a word, phrase, email address, phone-like or long number across all pages | Working |
| Redaction by free-form pattern (regular expression) | Not supported: a bad pattern could freeze the page |
| Redaction of scans and pictures of text by search | Not supported: only the file's text layer is searched. Drag instead |
| Watermark inside the editor, with a live preview of any page | Working |
| Page numbers inside the editor, with a live preview of any page | Working |
| Watermark or page numbers on a chosen range of pages | Not supported: they go on every page |
| Password protection when saving (AES-256, applied last, checked before download) | Working |
| Removing a password from a PDF | Working as the separate Unlock tool. Not inside the editor |

### Edit PDF workspace: export and reliability
| Feature | Status |
| --- | --- |
| Generate a valid downloadable PDF | Working |
| Original content preserved: only the pages you edited are touched (redacted pages are rebuilt as pictures) | Working |
| Edits preserved (text, shapes, drawings, images, signatures, annotations) | Working |
| Output checked before download is offered (opens, page count, edited pages draw, annotated pages hold their annotations, redacted pages hold no text, protected files are encrypted) | Working |
| A failed check fails the job and never offers a download | Working (tested) |
| Undo and redo (buttons, Ctrl+Z, Ctrl+Y) | Working |
| A warning before leaving the page with unsaved edits | Working |
| Real progress and a clear error when saving fails | Working |
| Cancel a save | Partial: "Stop waiting" stops the page waiting, but the job keeps running on the server |
| The original document is unchanged until export | Working (saving always makes a new copy) |