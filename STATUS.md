# Project status

Last updated after the Edit PDF workspace was completed and confirmed on real files.

**Tests.** Frontend: 188 passing (Vitest), with lint, type-check and the production build clean. Backend: 352 passing
(confirm this number on your machine).

## Working (built, automated tests, and checked in the browser with real files)

**Platform**
- Homepage with all requested sections, light and dark themes, responsive layout, keyboard navigation.
- Homepage upload box suggests the matching live tools and hands the chosen file to the tool you pick.
- Secure upload: file type detected from contents, size limit, PDF page limit, encrypted and damaged PDF handling,
  damaged and oversized image handling, Office file structure and size checks, macro-enabled files refused, safe
  filenames, random file IDs.
- Temporary storage with automatic expiry (default 60 minutes).
- Background jobs with real status (queued, running, succeeded, failed). No fake progress.
- Safe error messages. Failures are logged on the server, and users never see paths or stack traces.
- Abuse protection: per-address rate limits in nine buckets (Unlock and the OCR and Office tools are the strictest),
  request size caps applied before a body is stored, a cap on queued and running jobs, a cap on temporary storage,
  and security headers on the API and the website. The tool screens wait out a rate limit instead of failing.

**Live tools (30)**
- PDF (14): Merge, Split, Compress, Rotate, Delete pages, Extract pages, Reorder pages, Organize pages, Edit PDF, Add
  page numbers, Add watermark, Protect with password, Unlock (with a password you supply), Edit metadata.
- Conversion (7): PDF to JPG, PDF to PNG, JPG to PDF, PNG to PDF, JPG to PNG, PNG to JPG, WebP converter.
- Office to PDF (3): Word (.docx), Excel (.xlsx), PowerPoint (.pptx).
- OCR (3): OCR PDF, Searchable PDF (the same engine on two pages), Image to text. English only for now.
- Image tools (3): Compress image, Resize image, Crop image (drag-to-select editor with shape presets and numeric fields).

**Previews and visual editing**
- Page thumbnails for files you add (PDF.js in the browser), with lazy drawing and memory released off-screen.
- Page picking by thumbnail for Delete, Extract, Rotate (with a rotated preview) and PDF to image.
- Merge by page: every page of every file, drag-and-drop and arrow reordering, per-page rotate and remove.
- Split visually: "cut here" between pages, typed ranges that colour pages, or every page.
- Organize pages: select (click, shift-click, all pages of one file), rotate, duplicate, delete, move earlier or later,
  move to a position, insert blank pages (A4, Letter or matching the neighbour), drag and drop (a selected group moves
  together), undo and redo (buttons, Ctrl+Z, Ctrl+Y), and pages brought in from other PDFs.
- Source strip on every single-PDF tool, showing your document before you choose options.
- Result previews of the actual output: PDF pages (server-drawn thumbnails), the images a tool made (including the images
  inside a ZIP), original and compressed sizes drawn to scale for Compress.
- Live previews drawn by the real tool code: watermark, page numbers (with the page's true number), and the image-to-PDF
  page layout (page size, orientation, margin, per-image rotation).
- OCR results shown page by page beside the text the PDF now contains, read back from the result file, with Copy and
  Copy all text. Image to text shows your image beside the recognised text.
- Office source details read from inside the file (title, author, dates, sheets and hidden sheets, slide count, embedded
  images), then the pages of the actual converted PDF.

**Edit PDF workspace**
- Viewer: zoom (buttons, presets, Ctrl+wheel), fit width and fit page, page navigation, full screen, thumbnail sidebar,
  and only the pages near the screen are drawn.
- Text boxes (size, colour, bold, italic, underline, alignment), lines, arrows, rectangles, ellipses, freehand strokes,
  an eraser for marks you added, move and resize, undo and redo, and a warning before leaving with unsaved edits.
- Images (PNG, JPG, WebP) placed, moved, resized, rotated and cropped. Signatures drawn, typed or uploaded, and reused.
- Real PDF annotations: highlight, underline, strikethrough (snapping to lines of text) with optional comments, and
  sticky notes.
- Permanent redaction: drag black boxes (snapping to lines of text or exactly the box you drag). After a confirmation,
  each redacted page is rebuilt as a picture, and the server checks that no text or annotations remain on it.
- Find and redact: search every page for a word or phrase, email addresses, phone-like numbers or long numbers, review
  the matches, and add them as redactions.
- Watermark and page numbers for the whole document, with live previews of any page, applied when you save, under
  everything else you add.
- Password protection on save: the file is encrypted with AES-256 as the very last step and checked before download.
- A checked export: before a download is offered the server reopens the file, checks the page count, renders the edited
  pages, confirms annotated pages hold their annotations, confirms redacted pages hold no text, and confirms a protected
  file is encrypted and opens with its password.

## Built, awaiting confirmation in the browser

- The typed page-number fallback, shown when page previews can't load.

## Not built yet

**Tools still marked "Coming soon" on the site**
- PDF to Word, PDF to Excel and PDF to PowerPoint. LibreOffice does these poorly, so they are not offered until there
  is a reliable approach.
- Background removal (needs a local machine-learning model).
- OCR: table extraction.
- All AI tools: summariser, chat with PDF, invoice and contract extraction, comparison, translation, key dates.

**Not on the site yet**
- Edit PDF: a drag-to-crop box for images, fonts other than Helvetica, replacing images that are already in the PDF,
  editing text that is already in the PDF, free-form (regular expression) search for redaction, and organising pages or
  removing a password inside the editor (they exist as the separate Organize pages and Unlock tools).
- Flatten PDF and Repair PDF.
- Batch OCR.
- Legacy Office formats (.doc, .xls, .ppt).

**Platform**
- User accounts, dashboard, processing history, usage limits, AI credits, subscriptions, admin, teams.
- Per-account limits (the current limits are per connection address only).
- Redis job queue and Redis-backed rate limiting (both currently live in memory).
- Object storage backend (only local disk exists).
- Mobile device testing, accessibility audit, performance audit, deployment preparation.

## Known limitations

**General**
- Jobs and rate-limit counters are held in memory, so restarting the backend loses them, and they do not work across
  several server processes.
- "Stop waiting" stops the page polling but does not cancel the job on the server.
- Only two jobs run at once. OCR and Office conversion are slow, so a few of them can delay every other tool.
- OCR and Office conversion run as programs started by the main API process, with no sandbox.
- Run the backend without `--reload` on Windows.
- Running `npm run build` while `npm run dev` is running corrupts the dev server's cache. Stop it first.
- Browser extensions such as ad blockers and download managers can block the page from fetching a PDF. Results are
  therefore previewed through server-drawn images, and only the Download button fetches the file itself.

**Abuse protection**
- Limits are per connection address. People behind one network share a limit, and someone with many addresses can get
  around it. There is no cap on running jobs per address, only the global cap.
- `TRUST_PROXY_HEADERS` must stay off unless the API sits behind a proxy you control, because otherwise a client can
  fake its address and dodge the limits.
- The API sends a restrictive Content-Security-Policy, but the Next.js pages do not have one yet.
- The 503 responses for a busy server and full storage protect the machine but are not a queue: the person has to
  try again.

**PDF tools**
- Text-based PDFs (statements, tickets) shrink only a few percent when compressed. Scans and photo-heavy PDFs shrink
  much more.
- Merge, Organize, Delete, Extract and Reorder build the PDF page by page, so bookmarks, internal links and form fields
  may be lost.
- Watermarks are text only, in Latin scripts only, in one font.
- Metadata editing does not update embedded XMP metadata.
- Unlock only removes a password the user provides. It does not guess or crack passwords.
- A protected PDF is encrypted, so its result cannot be previewed.

**Edit PDF: general**
- Added text uses Helvetica only (with bold and italic), and only Latin letters, numbers and common symbols can be saved.
  Saving is switched off, with a message, while other characters are in a text box.
- Text and images that are already in the PDF can't be edited. What you add is a layer on top of the page, with text
  above drawings and images.
- A text box has no resize handle: its size follows its font size.
- Cropping an image is done with typed percentages in the panel, not with a box on the page.
- Strokes are simplified (wobbles under 0.6 points are smoothed out) and capped at 2,000 points each and 50,000 in total.
  There is no transparency, dashed lines or shadows, and the eraser removes whole marks, not parts of a stroke.
- Up to 500 items, 30 of them images (the server allows 50), made from at most 20 different image files, in one save.
- Images are kept at about 300 DPI at the size they are placed, so a huge photo placed small is reduced before it is saved.
- Signatures are pictures, not certified digital signatures. Typed signature styles depend on the fonts on your computer.
- The images you place stay in your browser until you save, and are then sent through the normal checked upload. They
  are deleted with your other temporary files. If a long session lets them expire, the editor sends them again once.
- Closing the tab with unsaved edits asks you to confirm. The undo history is in memory.
- Dragging, drawing and rotating use pointer events, which should also work with touch, but this has not been tried.
- The text position is accurate to the first line's baseline using the browser's font metrics. On a browser that
  can't measure them, text could sit up to about two points off.

**Edit PDF: annotations**
- Highlights, underlines and strikethroughs snap to lines of text only on pages that are not turned, and only for text
  set horizontally. Elsewhere they mark the box you drag. Snapping follows PDF text boxes, so highlighting part of a word
  marks the width you dragged. They can't be moved (delete and mark again), while notes can.
- Up to 200 annotations, 100 boxes in one markup and 2,000 characters per comment. No pop-up notes, replies or squiggly
  underline.

**Edit PDF: redaction**
- Redaction rebuilds each redacted page as a picture (200 DPI, never over 5,000 pixels on the longest side), so none of
  its text stays selectable and the file can grow. Bookmarks, document properties and links between pages are dropped
  from the whole file, and annotations and links on redacted pages are removed.
- Redaction areas can't be moved, only deleted and redrawn. At most 50 pages and 1,000 areas per save.
- Only the new file is clean: the original upload and any earlier copies still hold the text.
- Snapping follows PDF text boxes and works on unrotated pages with horizontal text. Elsewhere the area is exactly what
  you drag. Metadata of embedded files and form fields on non-redacted pages is not inspected.
- Find and redact only finds text in the file's text layer, so scans, pictures of text and turned pages can't be
  searched (the dialog lists them). A match covers the whole piece of text it falls in, so the black box can be wider
  than the match. A match split across two lines isn't found. The phone preset also catches some dates. Only plain-text
  search and the presets are offered, not free regular expressions.

**Edit PDF: stamps and passwords**
- The watermark and page numbers are not drawn in the editor view, and their previews show the original page without
  your other edits. They go on every page, with no page-range choice. Whether links and annotations already in your PDF
  survive stamping depends on the existing Watermark and Page numbers code, and has not been checked beyond the
  annotations you add.
- A forgotten password can't be recovered. The password is sent to the server only to encrypt that one file, and is not
  stored or logged. A protected result can't be previewed on the result screen.

**Previews and Organize**
- Drag and drop uses the browser's built-in drag, which works with a mouse but not on touch screens. The arrow and
  button controls cover keyboard and touch.
- Organize has no "replace page" button. To replace a page, add the new PDF, move its page into position, and delete
  the old one.
- Undo history is kept in memory for 100 steps. Adding or removing a file is not an undoable step.
- Split into several parts produces a ZIP of PDFs, which has no preview.
- Live previews cost a server render per change, after a short pause, and are rate limited.
- Result previews show the first eight pages or images.

**Images**
- Pillow re-encodes photos when building a PDF from images.
- Compress and Resize remove camera metadata, including colour profiles, which can shift colours slightly on
  wide-gamut photos. The image is rotated to match its orientation tag, so it looks the same.
- Maximum compression reduces PNGs to 256 colours, which can show on smooth gradients.
- Resize is capped at 20,000 pixels per side, 50 megapixels per image and 80 megapixels per job. There is no
  "fit inside a box" mode.
- Crop handles one image at a time, with no rotation or zoom, and the browser must be able to display the image.
- Compress, Resize and Crop keep the original format. Use the converters to change it.

**OCR**
- OCR is limited to 20 pages per job and 120 seconds per page, and needs Tesseract installed. Only English is
  installed so far.
- Accuracy depends on scan quality. Light text on a dark background is harder, and list numbers and bullets are often
  misread (seen on a dark-theme screenshot: bullets read as letters and symbols, some numerals dropped). There is no
  deskewing or image cleanup. Handwriting is not supported.
- OCR'd pages become images with an invisible text layer, so results can be larger than the original.
- The text shown beside each page is the PDF's text layer, so on pages with columns the reading order can differ from
  what you see. A page's text is cut off after 50,000 characters.
- OCR progress shows "running" only, not a per-page percentage.

**Office conversion**
- Needs LibreOffice installed. Limited to 120 seconds, one conversion at a time, and 500 output pages.
- Uses LibreOffice, so layout can differ from Microsoft Office. Fonts that are not installed on the server are
  substituted. Animations, transitions and embedded video are not included.
- A picture of the original Word, Excel or PowerPoint document cannot be drawn in the browser, so only facts read from
  the file are shown before converting. Word page and word counts appear only if the file recorded them, and can be out
  of date. Sheet names and slide counts are read from the file's structure and are exact.
- Zip size checks on Office uploads use sizes declared inside the file, which can be forged. The conversion timeout
  and process kill are the real backstop.
- LibreOffice may fetch external content (such as linked remote images) referenced inside documents. This has not been
  verified or blocked.

## Homepage copy to reconcile before any public launch

- **Security section:** each item is marked Built, In progress or Planned. Keep it in step with the code, for
  example update "Isolated processing" once separate workers exist. The request-rate limits item says "per connection
  address", which matches the code today.
- **Pricing:** all prices and limits are placeholders, and the plans list features that are not built yet (AI,
  batch, teams). Payments are disabled.
- **Privacy policy and terms:** not written. They are required before launch.

## Before deploying publicly (minimum)

1. HTTPS everywhere (passwords travel in request bodies), and a decision on `TRUST_PROXY_HEADERS` that matches the real
   proxy setup.
2. Real processing isolation: LibreOffice and Tesseract parse untrusted files, so they need a separate worker or
   container with no network access, CPU and memory limits, and automatic restarts. Also a malware-scanning decision.
3. Redis-backed jobs, rate limits and shared storage so more than one server process can run.
4. Authentication and per-account limits.
5. A Content-Security-Policy for the Next.js pages.
6. Privacy policy, terms, and a retention policy that matches the code.
7. Security review, accessibility audit and load testing.
8. Legal review of dependency licences. Tesseract, LibreOffice (MPL), PDF.js and the Python libraries in use were
   chosen as permissive; Ghostscript and PyMuPDF were avoided as AGPL.