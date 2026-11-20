# Project status

Last updated after Phase 4 (OCR). Backend test suite: 87 passing.

## Working (built, automated tests, and checked in the browser with real files)

**Platform**
- Homepage with all requested sections, light and dark themes, responsive layout, keyboard navigation.
- Homepage upload box suggests the matching live tools and hands the chosen file to the tool you pick.
- Secure upload: file type detected from contents, size limit, PDF page limit, encrypted and damaged PDF handling,
  damaged and oversized image handling, safe filenames, random file IDs.
- Temporary storage with automatic expiry (default 60 minutes).
- Background jobs with real status (queued, running, succeeded, failed). No fake progress.
- Safe error messages. Failures are logged on the server, and users never see paths or stack traces.

**Live tools (22)**
- PDF: Merge, Split, Compress, Rotate, Delete pages, Extract pages, Reorder pages, Add page numbers, Add watermark,
  Protect with password, Unlock (with a password you supply), Edit metadata.
- Conversion: PDF to JPG, PDF to PNG, JPG to PDF, PNG to PDF, JPG to PNG, PNG to JPG, WebP converter.
- OCR: OCR PDF, Searchable PDF (the same engine on two pages), Image to text. English only for now.

## Not built yet

**Tools still marked "Coming soon" on the site**
- Office conversions: PDF to and from Word, Excel and PowerPoint (needs LibreOffice).
- Image tools: compress, resize, crop, background removal.
- OCR: table extraction and batch OCR.
- All AI tools: summariser, chat with PDF, extraction, comparison, translation (Phase 5).
- Flatten PDF and Repair PDF.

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
- Only two jobs run at once. OCR is slow, so a few OCR jobs can delay every other tool.
- OCR runs inside the main API process with no sandbox. It is limited to 20 pages per job and 120 seconds per page.
- OCR'd pages become images with an invisible text layer, so results can be larger than the original. Accuracy depends
  on scan quality, and there is no deskewing or image cleanup. Handwriting is not supported.
- OCR progress shows "running" only, not a per-page percentage.
- OCR needs Tesseract installed on the machine. Only English is installed so far.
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

1. Rate limiting on every endpoint, with stricter limits on Unlock (password guessing) and OCR (CPU cost).
2. HTTPS everywhere (passwords travel in request bodies).
3. Real processing isolation (separate worker with resource limits) and a malware-scanning decision.
4. Redis-backed jobs and shared storage so more than one server process can run.
5. Authentication and per-user limits.
6. Privacy policy, terms, and a retention policy that matches the code.
7. Security review, accessibility audit and load testing.
8. Legal review of dependency licences. Tesseract and the Python libraries in use were chosen as permissive; Ghostscript
   and PyMuPDF were avoided as AGPL.