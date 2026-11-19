# Project status

Last updated at the end of Phase 2.

## Working (built, automated tests, and checked in the browser with real files)

**Platform**
- Homepage with all requested sections, light and dark themes, responsive layout, keyboard navigation.
- Secure upload: file type detected from contents, size limit, PDF page limit, encrypted and damaged PDF handling,
  damaged and oversized image handling, safe filenames, random file IDs.
- Temporary storage with automatic expiry (default 60 minutes).
- Background jobs with real status (queued, running, succeeded, failed). No fake progress.
- Safe error messages. Failures are logged on the server, and users never see paths or stack traces.

**Live tools (19)**
- PDF: Merge, Split, Compress, Rotate, Delete pages, Extract pages, Reorder pages, Add page numbers, Add watermark,
  Protect with password, Unlock (with a password you supply), Edit metadata.
- Conversion: PDF to JPG, PDF to PNG, JPG to PDF, PNG to PDF, JPG to PNG, PNG to JPG, WebP converter.

## Not built yet

**Tools still marked "Coming soon" on the site**
- Office conversions: PDF to and from Word, Excel and PowerPoint (needs LibreOffice, Phase 3).
- Image tools: compress, resize, crop, background removal.
- OCR: OCR PDF, image to text, searchable PDF, table extraction, batch OCR (Phase 4).
- All AI tools: summariser, chat with PDF, extraction, comparison, translation (Phase 5).
- Flatten PDF and Repair PDF (not started).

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
- Delete, Extract and Reorder rebuild the PDF page by page, so bookmarks, internal links and form fields may be lost.
- Reorder takes typed page numbers (no thumbnails or drag and drop).
- Watermarks are text only, in Latin scripts only, in one font.
- Metadata editing does not update embedded XMP metadata.
- Pillow re-encodes photos when building a PDF from images.
- Unlock only removes a password the user provides. It does not guess or crack passwords.
- Run the backend without `--reload` on Windows.

## Homepage copy to reconcile before any public launch

Some homepage text describes the intended product and is not fully true yet:

- **"Isolated processing"** (Security section): documents are currently processed inside the main API process. There is
  no sandbox or separate worker. Either build real isolation or reword the claim.
- **"Abuse protection"**: size and page limits exist, but there is no rate limiting yet.
- **Pricing**: all prices and limits are placeholders. Payments are disabled.
- **Upload box in the hero**: it validates files in the browser only and is not connected to any tool.
- **Privacy policy and terms**: not written. They are required before launch (GDPR-conscious operation).

## Before deploying publicly (minimum)

1. Rate limiting on every endpoint, with stricter limits on Unlock (password guessing).
2. HTTPS everywhere (passwords travel in request bodies).
3. Real processing isolation (separate worker with resource limits) and a malware-scanning decision.
4. Redis-backed jobs and shared storage so more than one server process can run.
5. Authentication and per-user limits.
6. Privacy policy, terms, and a retention policy that matches the code.
7. Security review, accessibility audit and load testing.
8. Legal review of dependency licences.