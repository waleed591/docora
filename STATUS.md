# Project status

Last updated after the security hardening batch. Backend test suite: 165 passing.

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
- Abuse protection: per-address rate limits in seven buckets (Unlock and the OCR and Office tools are the strictest),
  request size caps applied before a body is stored, a cap on queued and running jobs, a cap on temporary storage,
  and security headers on the API and the website. The tool screens wait out a rate limit instead of failing.

**Live tools (28)**
- PDF (12): Merge, Split, Compress, Rotate, Delete pages, Extract pages, Reorder pages, Add page numbers, Add
  watermark, Protect with password, Unlock (with a password you supply), Edit metadata.
- Conversion (7): PDF to JPG, PDF to PNG, JPG to PDF, PNG to PDF, JPG to PNG, PNG to JPG, WebP converter.
- Office to PDF (3): Word (.docx), Excel (.xlsx), PowerPoint (.pptx).
- OCR (3): OCR PDF, Searchable PDF (the same engine on two pages), Image to text. English only for now.
- Image tools (3): Compress image, Resize image, Crop image (drag-to-select editor with shape presets and numeric fields).

## Not built yet

**Tools still marked "Coming soon" on the site**
- PDF to Word, PDF to Excel and PDF to PowerPoint. LibreOffice does these poorly, so they are not offered until there
  is a reliable approach.
- Background removal (needs a local machine-learning model).
- OCR: table extraction.
- All AI tools: summariser, chat with PDF, invoice and contract extraction, comparison, translation, key dates (Phase 5).

**Not on the site yet**
- Flatten PDF and Repair PDF.
- Batch OCR.
- Legacy Office formats (.doc, .xls, .ppt).

**Platform**
- User accounts, dashboard, processing history, usage limits, AI credits, subscriptions, admin, teams (Phase 6).
- Per-account limits (the current limits are per connection address only).
- Redis job queue and Redis-backed rate limiting (both currently live in memory).
- Object storage backend (only local disk exists).
- Mobile device testing, accessibility audit, performance audit, deployment preparation (Phase 7).

## Known limitations

**General**
- Jobs and rate-limit counters are held in memory, so restarting the backend loses them, and they do not work across
  several server processes.
- "Stop waiting" stops the page polling but does not cancel the job on the server.
- Only two jobs run at once. OCR and Office conversion are slow, so a few of them can delay every other tool.
- OCR and Office conversion run as programs started by the main API process, with no sandbox.
- Run the backend without `--reload` on Windows.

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
- Delete, Extract and Reorder rebuild the PDF page by page, so bookmarks, internal links and form fields may be lost.
- Reorder takes typed page numbers (no thumbnails or drag and drop).
- Watermarks are text only, in Latin scripts only, in one font.
- Metadata editing does not update embedded XMP metadata.
- Unlock only removes a password the user provides. It does not guess or crack passwords.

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
- OCR'd pages become images with an invisible text layer, so results can be larger than the original. Accuracy depends
  on scan quality, and there is no deskewing or image cleanup. Handwriting is not supported.
- OCR progress shows "running" only, not a per-page percentage.

**Office conversion**
- Needs LibreOffice installed. Limited to 120 seconds, one conversion at a time, and 500 output pages.
- Uses LibreOffice, so layout can differ from Microsoft Office. Fonts that are not installed on the server are
  substituted. Animations, transitions and embedded video are not included.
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
8. Legal review of dependency licences. Tesseract, LibreOffice (MPL) and the Python libraries in use were chosen as
   permissive; Ghostscript and PyMuPDF were avoided as AGPL.