# Project status

Last updated after Phase 3 (Office to PDF). Backend test suite: 103 passing.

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

**Live tools (25)**
- PDF: Merge, Split, Compress, Rotate, Delete pages, Extract pages, Reorder pages, Add page numbers, Add watermark,
  Protect with password, Unlock (with a password you supply), Edit metadata.
- Conversion: PDF to JPG, PDF to PNG, JPG to PDF, PNG to PDF, JPG to PNG, PNG to JPG, WebP converter.
- Office to PDF: Word (.docx), Excel (.xlsx), PowerPoint (.pptx).
- OCR: OCR PDF, Searchable PDF (the same engine on two pages), Image to text. English only for now.

## Not built yet

**Tools still marked "Coming soon" on the site**
- PDF to Word, PDF to Excel and PDF to PowerPoint. LibreOffice does these poorly, so they are not offered until
  there is a reliable approach.
- Image tools: compress, resize, crop, background removal.
- OCR: table extraction and batch OCR.
- All AI tools: summariser, chat with PDF, extraction, comparison, translation (Phase 5).
- Flatten PDF and Repair PDF.
- Legacy Office formats (.doc, .xls, .ppt).

**Platform**
- User accounts, dashboard, processing history, usage limits, AI credits, subscriptions, admin, teams (Phase 6).
- Rate limiting (Phase 7).
- Redis job queue (jobs currently live in memory).
- Object storage backend (only local disk exists).
- Mobile device testing, accessibility audit, performance audit, deployment preparation (Phase 7).

## Known limitations

- Text-based PDFs (statements, tickets) shrink only a few percent when compressed. Scans and photo-heavy PDFs shrink much more.
- Jobs are held in memory, so restarting the backend loses them.
- "Stop waiting" stops the page polling but does not cancel the job on the server.
- Only two jobs run at once. OCR and Office conversion are slow, so a few of them can delay every other tool.
- OCR and Office conversion run as programs started by the main API process, with no sandbox. OCR is limited to 20
  pages per job and 120 seconds per page. Office conversion is limited to 120 seconds, one conversion at a time, and
  500 output pages.
- Office conversion uses LibreOffice, so layout can differ from Microsoft Office. Fonts that are not installed on the
  server are substituted. Animations, transitions and embedded video are not included.
- Zip size checks on Office uploads use sizes declared inside the file, which can be forged. The conversion timeout
  and process kill are the real backstop.
- LibreOffice may fetch external content (such as linked remote images) referenced inside documents. This has not been
  verified or blocked.
- OCR'd pages become images with an invisible text layer, so results can be larger than the original. Accuracy depends
  on scan quality, and there is no deskewing or image cleanup. Handwriting is not supported.
- OCR progress shows "running" only, not a per-page percentage.
- OCR needs Tesseract and Office conversion needs LibreOffice installed on the machine. Only English is installed for OCR.
- Delete, Extract and Reorder rebuild the PDF page by page, so bookmarks, internal links and form fields may be lost.
- Reorder takes typed page numbers (no thumbnails or drag and drop).
- Watermarks are text only, in Latin scripts only, in one font.
- Metadata editing does not update embedded XMP metadata.
- Pillow re-encodes photos when building a PDF from images.
- Unlock only removes a password the user provides. It does not guess or crack passwords.
- Run the backend without `--reload` on Windows.

## Homepage copy to reconcile before any public launch

- **Security section:** each item is marked Built, In progress or Planned. Keep it in step with the code, for
  example update "Isolated processing" once separate workers exist.
- **Pricing:** all prices and limits are placeholders, and the plans list features that are not built yet (AI,
  batch, teams). Payments are disabled.
- **Privacy policy and terms:** not written. They are required before launch.

## Before deploying publicly (minimum)

1. Rate limiting on every endpoint, with stricter limits on Unlock (password guessing) and on OCR and Office
   conversion (CPU cost).
2. HTTPS everywhere (passwords travel in request bodies).
3. Real processing isolation: LibreOffice and Tesseract parse untrusted files, so they need a separate worker or
   container with no network access, CPU and memory limits, and automatic restarts. Also a malware-scanning decision.
4. Redis-backed jobs and shared storage so more than one server process can run.
5. Authentication and per-user limits.
6. Privacy policy, terms, and a retention policy that matches the code.
7. Security review, accessibility audit and load testing.
8. Legal review of dependency licences. Tesseract, LibreOffice (MPL) and the Python libraries in use were chosen as
   permissive; Ghostscript and PyMuPDF were avoided as AGPL.