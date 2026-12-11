# API reference

Base URL (local): `http://localhost:8000`. Interactive documentation: `/docs`.

## Conventions

- Files are uploaded once, then referenced by `file_id` in tool requests. Uploads and results expire after the
  configured time (default 60 minutes).
- Every tool starts a **job** and returns `202 Accepted` with a job object. Poll the job until it finishes.
- Errors use one shape:

```json
{ "error": { "code": "invalid_range", "message": "\u201c9\u201d is outside this document, which has 3 pages." } }
```

- Request validation errors (wrong field types, values out of range) return `422` from FastAPI's validator.
- Problems found while a job runs (a wrong password, nothing recognised, a result that would be too long) don't change
  the `202`. The job finishes with `status: "failed"` and an `error_code` and `error_message`.
- Any request can return `429 rate_limited`, and any tool or upload request can return `503 server_busy` or
  `503 storage_full`. See [Limits and protection](#limits-and-protection).
- Page lists use the format `1-3, 5, 8-10`.

## Limits and protection

Limits are counted per client address and kept in memory, so they reset when the server restarts. Setting
`RATE_LIMIT_MULTIPLIER` scales all of them, and `RATE_LIMIT_ENABLED=false` turns them off.

| Bucket | Applies to | Limit |
| --- | --- | --- |
| uploads | `POST /api/uploads`, `POST /api/uploads/locked` | 60 per minute |
| tools | all other `POST /api/tools/...` routes, including `edit-pdf` | 60 per minute |
| previews | `POST /api/tools/.../preview` | 120 per minute |
| heavy | `ocr-pdf`, `image-to-text`, `office-to-pdf` | 20 per 10 minutes |
| unlock | `unlock-pdf` (every attempt is a password guess) | 10 per 10 minutes |
| polling | `GET /api/jobs/{job_id}` | 300 per minute |
| downloads | `GET /api/jobs/{job_id}/download` and `/preview` | 60 per minute |
| thumbnails | `GET /api/jobs/{job_id}/thumbnails`, `/thumbnails/{page}`, `/images`, `/images/{index}`, `/text/{page}` | 240 per minute |
| reads | other `GET /api/...` routes | 120 per minute |

`/health` and `/docs` are not limited.

A request over its limit returns `429` with a `Retry-After` header (seconds) and the usual error shape:

```json
{ "error": { "code": "rate_limited", "message": "Too many requests. Please wait 12 seconds and try again." } }
```

Requests that are refused without being counted against a person's limit:

| Status | Code | When |
| --- | --- | --- |
| 413 | `file_too_large` | An upload is over the size limit. Checked while the request arrives, before it is stored |
| 413 | `request_too_large` | A JSON request body is over 1 MB |
| 503 | `server_busy` | Too many jobs are queued or running across all users. Includes `Retry-After: 30` |
| 503 | `storage_full` | Temporary storage is full, so new uploads are refused. Includes `Retry-After: 60` |

All API responses carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`
and a restrictive `Content-Security-Policy`. Downloads are sent as attachments.

`X-Forwarded-For` is ignored unless `TRUST_PROXY_HEADERS` is on, and then only its last entry is believed, because
earlier entries can be forged by the client.

## Uploads

### `POST /api/uploads`
Multipart form with one field, `file`. Accepts PDF, PNG, JPEG, WebP and modern Office files (.docx, .xlsx, .pptx),
identified by content, not extension. Returns `201`:

```json
{ "id": "…32 hex characters…", "name": "report.pdf", "size": 12345, "kind": "pdf", "pages": 3 }
```

`kind` is `pdf`, `png`, `jpeg`, `webp`, `docx`, `xlsx` or `pptx`. `pages` is set for PDFs only.

Errors: `file_empty`, `file_too_large` (413), `unsupported_type` (415), `pdf_encrypted`, `pdf_damaged`, `pdf_empty`,
`pdf_too_many_pages`, `image_damaged`, `image_too_large`, `office_damaged`, `office_too_large`, `office_too_complex`,
`macros_not_supported`, `storage_full` (503), `rate_limited` (429). Office files are checked for a valid structure, a
sane unpacked size and the absence of macros. Legacy .doc, .xls and .ppt files are rejected as `unsupported_type`.

### `POST /api/uploads/locked`
Same form, used only by the Unlock tool. Accepts only password-protected PDFs. Files uploaded here cannot be used by
any other tool. Errors: `unsupported_type`, `pdf_damaged`, `pdf_not_encrypted`, plus the size, storage and rate-limit
errors above.

## Jobs

### `GET /api/jobs/{job_id}`
```json
{
  "id": "…", "tool": "merge-pdf", "status": "succeeded",
  "error_code": null, "error_message": null,
  "result_name": "merged.pdf", "result_size": 4096,
  "download_url": "/api/jobs/…/download"
}
```
`status` is `queued`, `running`, `succeeded` or `failed`. `download_url` is set only when the job succeeded. When a
job fails, `error_code` and `error_message` describe why. `404 job_not_found` if the job has expired.

### `GET /api/jobs/{job_id}/download`
Returns the result file (PDF, image, ZIP or plain text, depending on the tool) as an attachment. `409 job_not_ready`
if the job has not succeeded. `404` if the job or file has expired.

### Previewing a result

The website previews results through the routes below instead of fetching the whole PDF, because some browser
extensions block a PDF fetched by the page. All of them return `409 job_not_ready` until the job has succeeded, and
`404` if the job or file has expired.

| Route | Result |
| --- | --- |
| `GET /api/jobs/{job_id}/preview` | The PDF result, served inline instead of as an attachment. `400 not_previewable` for results that are not PDFs |
| `GET /api/jobs/{job_id}/thumbnails` | For a PDF result, `{ "pages": 5 }` |
| `GET /api/jobs/{job_id}/thumbnails/{page}` | One page (numbered from 1) as a PNG with its longest side at 320 pixels, drawn from the actual result file with the page's rotation applied. `404 invalid_page` beyond the last page |
| `GET /api/jobs/{job_id}/text/{page}` | `{ "page": 1, "text": "…", "truncated": false }`: the text held by that page of a PDF result, read back out of the result file, so it is what searching the download would find. Cut off after 50,000 characters (`truncated`). `404 invalid_page` |
| `GET /api/jobs/{job_id}/images` | For a result that is an image, or a ZIP containing images, `{ "images": [ { "index": 0, "name": "doc-page-1.png" } ] }` (up to 200) |
| `GET /api/jobs/{job_id}/images/{index}` | One image from that list, served inline. `404 invalid_image` beyond the end of the list |

`thumbnails`, `thumbnails/{page}` and `text/{page}` return `400 not_previewable` for results that are not PDFs.
`images` and `images/{index}` return `400 not_previewable` for results that hold no images, such as a PDF, or a ZIP of
PDFs from Split. A password-protected result (from Protect, or Edit PDF with a password) can't be rendered, so these
routes can't preview it.

## Tools

All tool routes are `POST /api/tools/<name>` with a JSON body and return a job. Wrong file kinds return
`400 wrong_file_type`. Unknown or expired files return `404 file_not_found`.

### PDF tools

| Route | Body | Result |
| --- | --- | --- |
| `merge-pdf` | `file_ids` (2 to 20 PDFs, in order) | `merged.pdf` |
| `assemble-pdf` | `items`: an ordered list, up to 1000 pages from up to 20 uploaded PDFs. Each item is either a page `{ file_id, page, rotation }` (`rotation` 0, 90, 180 or 270, added clockwise to the page's own) or a blank page `{ blank }` where `blank` is `match` (the size of the page before it, or after it if first), `a4` or `letter`. A page may appear more than once | `merged.pdf` for several files, or `<name>-organized.pdf` for one. Errors: `invalid_page`, `too_many_pages`, `too_many_files`, `no_source_pages` (only blank pages) |
| `split-pdf` | `file_id`, `mode` (`ranges` or `each`), `ranges` (required for `ranges`) | PDF, or `split.zip` for several parts |
| `compress-pdf` | `file_id`, `level` (`low`, `recommended`, `strong`) | `<name>-compressed.pdf`. The job fails with `already_optimised` if it cannot get smaller |
| `rotate-pdf` | `file_id`, `angle` (90, 180, 270), `pages` (optional, default all) | `<name>-rotated.pdf` |
| `delete-pages` | `file_id`, `pages` | `<name>-edited.pdf`. `no_pages_left` if every page would go |
| `extract-pages` | `file_id`, `pages` | `<name>-extract.pdf`, pages in document order |
| `reorder-pages` | `file_id`, `order` (every page exactly once; `5-1` runs backwards) | `<name>-reordered.pdf`. `invalid_order` if pages are missing or repeated |
| `page-numbers` | `file_id`, `position`, `format`, `start`, `skip_first` | `<name>-numbered.pdf` |
| `watermark-pdf` | `file_id`, `text` (up to 60 Latin characters), `layout`, `size`, `color`, `opacity` (10 to 100) | `<name>-watermarked.pdf`. `unsupported_characters` for other scripts |
| `protect-pdf` | `file_id`, `password` (4 to 128 characters) | `<name>-protected.pdf`, AES-256 encrypted |
| `unlock-pdf` | `file_id` (from `/api/uploads/locked`), `password` | `<name>-unlocked.pdf`. The job fails with `wrong_password` if incorrect |
| `pdf-metadata` | `file_id`, `title`, `author`, `subject`, `keywords` (blank clears a field) | `<name>-updated.pdf` |

`assemble-pdf` builds the output page by page from the pages you list, so bookmarks, internal links and form fields
from the source files are not carried over. The Merge PDF and Organize pages tools use it. `merge-pdf` remains
available and unchanged.

`page-numbers` options: `position` is `bottom-left`, `bottom-center`, `bottom-right`, `top-left`, `top-center` or
`top-right`. `format` is `number`, `page_n`, `page_n_of_total` or `n_of_total`. `start` is 1 to 9999. `skip_first`
leaves the first page unnumbered.

`watermark-pdf` options: `layout` is `diagonal` or `horizontal`, `size` is `small`, `medium` or `large`, and `color`
is `grey`, `red` or `blue`.

Invalid page lists return `400 invalid_range`.

### Live previews

| Route | Body | Result |
| --- | --- | --- |
| `watermark-pdf/preview` | The `watermark-pdf` body plus `page` (default 1) | A PNG of that page as it will look |
| `page-numbers/preview` | The `page-numbers` body plus `page` (default 1) | A PNG of that page, with the number it will really get |
| `images-to-pdf/preview` | The `images-to-pdf` body plus `index` (which image, default 0) | A PNG of that image on its page |

These run the same code as the real tools on a single page or image, so the preview matches the result. Errors are the
same as the real tools, plus `400 invalid_page` for a page beyond the end of the document and `400 invalid_image`
for an image index beyond the end of the list. The Edit PDF workspace uses the watermark and page-number previews.

### Conversion tools

| Route | Body | Result |
| --- | --- | --- |
| `pdf-to-images` | `file_id`, `format` (`jpg`, `png`), `dpi` (72, 150, 300), `pages` (optional, default all) | One image, or `<name>-images.zip` for several pages. Maximum 100 pages per run (`too_many_pages_for_export`) |
| `images-to-pdf` | `file_ids` (1 to 20 images, in order), `page_size` (`image`, `a4`, `letter`), `orientation` (`auto`, `portrait`, `landscape`; used for `a4` and `letter`), `margin` (`none`, `small` 0.25 in, `medium` 0.5 in, `large` 1 in), `rotations` (optional, one of 0, 90, 180 or 270 clockwise per image; its length must match `file_ids`) | One PDF, one image per page. With `page_size` `image`, a margin adds a white border around the image |
| `convert-image` | `file_ids` (1 to 20 images), `target` (`jpeg`, `png`, `webp`), `quality` (40 to 100) | One image, or `converted-images.zip` for several. Transparency becomes white when converting to JPEG |
| `office-to-pdf` | `file_id` (an uploaded .docx, .xlsx or .pptx), `source` (`word`, `excel` or `powerpoint`, which must match the file) | `<name>.pdf`. The job fails with `conversion_failed`, `office_timeout` or `output_too_long` (over 500 pages) |

`office-to-pdf` returns `503 office_unavailable` if LibreOffice cannot be found.

### Text recognition (OCR)

| Route | Body | Result |
| --- | --- | --- |
| `ocr-pdf` | `file_id`, `language` (default `eng`), `skip_text` (default `true`) | `<name>-searchable.pdf`. Up to 20 pages (`too_many_pages_for_ocr`). The job fails with `already_searchable` if every page already has text, or `no_text_found` if nothing is recognised |
| `image-to-text` | `file_id` (JPG, PNG or WebP), `language` (default `eng`) | `<name>.txt`, UTF-8 plain text. The job fails with `no_text_found` if nothing is recognised |

With `skip_text` on, pages that already contain text are kept as they are and only the other pages are recognised.
Language values are Tesseract codes, and several can be joined with `+` (for example `eng+fra`, up to three).
Other errors: `invalid_language` (400) for a language that isn't installed, `ocr_timeout`, `ocr_failed` and
`503 ocr_unavailable` if Tesseract cannot be found.

### Image tools

| Route | Body | Result |
| --- | --- | --- |
| `compress-image` | `file_ids` (1 to 20 images), `level` (`low`, `recommended`, `strong`) | `<name>-compressed.<ext>`, or `compressed-images.zip` for several. Format is kept |
| `resize-image` | `file_ids` (1 to 20 images), `mode`, plus the size fields that mode needs | `<name>-resized.<ext>`, or `resized-images.zip` for several. Format is kept |
| `crop-image` | `file_id`, `x`, `y`, `width`, `height` (pixels) | `<name>-cropped.<ext>`. Format is kept |

`compress-image`: an image that cannot be made smaller is returned unchanged inside the result. If none of the images
get smaller, the job fails with `already_optimised`. Metadata is removed. At `strong`, PNGs are reduced to 256 colours.

`resize-image` modes:

- `percent`: `percent` from 5 to 400.
- `width`: `width` from 1 to 20,000, with the height following the shape of the image.
- `height`: `height` from 1 to 20,000, with the width following the shape of the image.
- `exact`: both `width` and `height`. The image may be stretched.

A missing size for the chosen mode returns `400 invalid_size`. The output is limited to 20,000 pixels per side, 50
megapixels per image and 80 megapixels per job. A request over those limits starts a job that fails with
`resize_too_large`.

`crop-image`: coordinates are measured in pixels from the top-left of the image **as displayed**, with any camera
rotation already applied. An area outside the image returns `400 invalid_crop`.

### Edit PDF

`POST /api/tools/edit-pdf` with `{ "file_id": "…", "objects": [ … ] }` (up to 500 objects). It starts a job and returns
`<name>-edited.pdf`. Original pages are kept as they are, and only the pages you edited are touched. Before the result is
offered, the server reopens it, checks the page count, renders every edited page (up to 25) and confirms every annotated
page holds at least the annotations it should. If a check fails the job fails with `export_invalid` and nothing is
offered. A request that saves nothing is refused with `400 nothing_to_save` (or `422` if it carries no objects, no
stamps and no password at all), and a page beyond the end with `400 invalid_page`.

Coordinates are PDF points measured from the top-left of the page **as displayed** (after the page's own rotation),
and colours are `#rrggbb`. Each object has `type` and `page`, plus:

| `type` | Fields |
| --- | --- |
| `text` | `x`, `y` (the top-left of the first line), `text` (up to 5,000 characters), `size` (4 to 200), `color`, `bold`, `italic`, `underline`, `align` (`left`, `center` or `right`, relative to the widest line) |
| `line`, `arrow` | `x1`, `y1`, `x2`, `y2`, `color`, `width` (0.5 to 40). An arrow's head is at the end point |
| `rect`, `ellipse` | `x`, `y` (top-left of the box), `w`, `h` (at least 0.5), `color` (outline), `width` (0.5 to 40), `fill` (a colour, or null for none) |
| `freehand` | `points` (a list of `[x, y]`, 2 to 2,000 each, 50,000 in total across the request), `color`, `width` |
| `image` | `x`, `y`, `w`, `h` (the image's box before it is turned; `w` and `h` at least 1), `rotation` (degrees clockwise about the centre, -360 to 360), `file_id` (an image already uploaded with `POST /api/uploads`), `crop` (`[left, top, right, bottom]`, each a fraction from 0 to 0.9, with at most 0.9 removed along either direction) |
| `highlight`, `underline`, `strikeout` | `color`, `rects` (1 to 100 rectangles as `[x0, y0, x1, y1]` in points from the top-left of the page as displayed, each at least 0.5 points wide and tall), `comment` (optional, up to 2,000 characters). Saved as a real PDF annotation with `QuadPoints`, so other viewers show it as a highlight, underline or strikethrough. A highlight blends with the text beneath it (multiply) |
| `note` | `x`, `y` (top-left of the 20 point icon), `text` (up to 2,000 characters; a note with nothing written is left out), `color`. Saved as a real PDF sticky note (`Text` annotation) |
| `redact` | `rects` (1 to 100 rectangles as `[x0, y0, x1, y1]`, each at least 0.5 points wide and tall). **Permanent.** See below |
| `flatten-pdf` | `file_id`, `dpi` (`150`, `200` or `300`, default 200) | `<name>-flattened.pdf`. Every page is drawn at that resolution, with annotations and form fields, and rebuilt as a picture, so no text or annotations remain (checked before download). Up to 100 pages (`too_many_pages_for_flatten`) |

The request may also carry `watermark` (`text` 1 to 60 Latin characters, `layout` `diagonal` or `horizontal`, `size`
`small`, `medium` or `large`, `color` `grey`, `red` or `blue`, `opacity` 10 to 100) and `page_numbers` (`position`,
`format`, `start` 1 to 9999 and `skip_first`, with the same values as the Page numbers tool). Either one, or both, can be
sent with no objects. They are applied to every page first, using the same code as the Watermark and Page numbers tools,
and every other edit is placed on top of them. A blank watermark returns `400 invalid_text`, and other scripts
`400 unsupported_characters`.

It may also carry `password` (4 to 128 characters). It can be sent with no objects, and it is applied last, after every
edit, stamp and redaction have been made and checked: the saved file is encrypted with AES-256 and needs the password to
open. The server then reopens it and checks that it is encrypted, that an empty password doesn't open it, and that the
password does, with every page. The password is not stored or logged and is never returned. A blank password or one with
control characters returns `400 invalid_password`. An encrypted result can't be previewed, and downloads normally.

An image (including a signature, which is just an image) is placed by first uploading it (PNG, JPG or WebP) through the
normal upload route and then naming its `file_id`. At most 50 images may be placed in one request, made from at most 20
different image files (`400 too_many_images`). An upload that isn't an image is refused with `400 wrong_file_type`, and
an unknown or expired one with `404 file_not_found`. Transparent PNGs and WebPs keep their transparency, JPEG photos
stay JPEG, and a picture is kept at no more than about 300 DPI at the size it is placed. The job fails with
`image_damaged` if an image can't be read, or `images_too_large` if the images are too large to process together.

**Stacking.** On each page the drawings and images are placed first, in the order given, and text boxes go on top of
them. Highlights, underlines, strikethroughs and notes are then added as real PDF annotations, using the page's rotation,
so they show correctly on turned pages and a note's icon stays upright. They are added to the page's own annotation
list, so links and annotations already in the PDF are kept. At most 200 annotations can be added at once
(`400 too_many_annotations`).

**Redaction.** It runs after every other edit, so it also covers text, drawings, images, stamps and annotations you
added on the same page. Every page with a redaction is drawn at 200 DPI, the areas are painted solid black, and the page
is rebuilt from that picture alone: the covered text, vector content and annotations of that page are not in the new
file, and none of its text stays selectable, including text outside the black boxes. Annotations you added on that page
are flattened into the picture. The rebuilt file does not carry over bookmarks, document properties or links between
pages, because these can hold text from a redacted page. Your original upload is not changed. At most 50 pages and 1,000
areas can be redacted per request (`400 too_many_redactions`). Before the result is offered, the server checks that each
redacted page has no extractable text and no annotations, and fails the job with `export_invalid` if one does. The
editor's "find and redact" feature searches in the browser and sends the matches as ordinary `redact` areas.

Text can only use characters from the built-in PDF fonts (Latin letters, numbers and common symbols, plus a new line),
otherwise `400 unsupported_characters`. A comment on a highlight or note may use any characters. Too many points
returns `400 too_many_points`.

### AI tools

| Route | Body | Result |
| --- | --- | --- |
| `POST /api/tools/ai/summarize` | `file_id` (a PDF), `length` (`short`, `medium`, `long`), `consent` (must be `true`) | `{ "summary", "provider", "pages_used", "pages_total", "chars_sent", "truncated" }`. A direct response, not a job. Reads up to 50 pages and about 60,000 characters (`truncated` says if that cut the document short). `400 consent_required` without consent, `422 no_text_found` for a PDF with no text layer, `503 ai_unavailable` if the configured provider isn't available |
| `POST /api/tools/ai/chat` | `file_id`, `question` (1 to 1,000 characters), `history` (up to 20 earlier `{ role: "user" or "assistant", text }` turns, of which the last 6 are used), `consent` (`true`), `consent_provider` | `{ "answer", "cited_pages", "provider", "label", "pages_used", "pages_total", "chars_sent", "truncated" }`. Stateless: the document text (up to 50 pages and about 60,000 characters) is read and sent again for every question. `cited_pages` lists the pages the answer cites as `[p. N]`, keeping only real ones. `400 consent_required`, `400 empty_question`, `422 no_text_found`, `429 ai_daily_limit`, `503 ai_unavailable` or `ai_busy` |
| `GET /api/tools/ai/info` | none | `{ "provider", "label", "external" }`: the active provider, and whether the text leaves the server |
| `POST /api/tools/extract-key-info` | `file_id` | `{ "dates", "amounts", "capped", "pages_scanned", "pages_total", "truncated" }`, each item `{ "text", "page", "context" }`. Pattern matching on the server, no AI and no outside call. Up to 100 pages. `422 no_text_found` for a PDF with no text layer |
| `POST /api/tools/ai/extract` | `file_id`, `kind` (`invoice` or `contract`), `consent` (`true`), `consent_provider` | `{ "kind", "fields": [ { "key", "label", "value", "page" } ], "line_items": [ { "description", "quantity", "unit_price", "amount" } ], "provider", "label", "pages_used", "pages_total", "chars_sent", "truncated" }`. A fixed list of fields per kind. `value` is null when the document doesn't state it, and `page` is only kept if it is a real page of the document. Line items are for invoices. The built-in provider finds only labelled fields. `400 consent_required`, `422 no_text_found`, `502 ai_failed` |
| `POST /api/tools/ai/translate` | `file_id`, `target` (one of 15 language codes), `first_page` (default 1), `last_page` (optional), `consent`, `consent_provider` | `{ "translation", "target", "target_name", "provider", "label", "first_page", "last_page", "pages_total", "chars_sent", "truncated" }`. Up to 10 pages and 15,000 characters per request, with `[Page N]` markers kept. `503 translation_needs_ai` with the built-in provider, `400 invalid_page`, `400 consent_required`, `422 no_text_found` |
| `POST /api/tools/compare-pdfs` | `file_id_a`, `file_id_b` | `{ "changes": [ { "kind": "changed", "removed" or "added", "before": { "text", "pages" } or null, "after": ... } ], "same_sentences", "removed_sentences", "added_sentences", "similarity", "capped", "pages_a", "pages_b", "name_a", "name_b", "truncated", "max_pages" }`. A sentence-by-sentence text comparison on the server, with no AI and no outside call. Up to 100 pages and 4,000 sentences per file, and 300 changes listed. `422 no_text_found` |

The `mock` provider (the `AI_PROVIDER` default) is a basic extractive summariser that runs on the server and sends nothing
outside it. Real AI services are separate providers behind the same interface.

### Information routes

These are `GET` routes that return facts about an uploaded file, and they are not jobs.

| Route | Result |
| --- | --- |
| `GET /api/tools/ocr-languages` | The languages installed for text recognition: `{ "languages": [ { "code": "eng", "name": "English" } ] }` |
| `GET /api/tools/pdf-metadata/{file_id}` | The current `title`, `author`, `subject` and `keywords` of an uploaded PDF |
| `GET /api/tools/office-info/{file_id}` | For an uploaded .docx, .xlsx or .pptx: `{ "kind": "xlsx", "facts": [ { "label": "Sheets", "value": "3" } ] }`. Facts are read from inside the file: title, author and dates, plus Word embedded images, Excel sheet names (and hidden sheets), PowerPoint slide count, speaker-note slides and embedded media. Word page and word counts appear only if the file recorded them. `400 wrong_file_type` for other files, `422 office_damaged` if the file can't be read |

## System

### `GET /health`
Returns `{ "status": "ok", "app": "…", "environment": "…", "ai_provider": "…" }`. Not rate limited.