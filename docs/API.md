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
- Page lists use the format `1-3, 5, 8-10`.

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
`macros_not_supported`. Office files are checked for a valid structure, a sane unpacked size and the absence of macros.
Legacy .doc, .xls and .ppt files are rejected as `unsupported_type`.

### `POST /api/uploads/locked`
Same form, used only by the Unlock tool. Accepts only password-protected PDFs. Files uploaded here cannot be used by
any other tool. Errors: `unsupported_type`, `pdf_damaged`, `pdf_not_encrypted`.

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
Returns the result file (PDF, image, ZIP or plain text, depending on the tool). `409 job_not_ready` if the job has not
succeeded. `404` if the job or file has expired.

## Tools

All tool routes are `POST /api/tools/<name>` with a JSON body and return a job. Wrong file kinds return
`400 wrong_file_type`. Unknown or expired files return `404 file_not_found`.

### PDF tools

| Route | Body | Result |
| --- | --- | --- |
| `merge-pdf` | `file_ids` (2 to 20 PDFs, in order) | `merged.pdf` |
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

`page-numbers` options: `position` is `bottom-left`, `bottom-center`, `bottom-right`, `top-left`, `top-center` or
`top-right`. `format` is `number`, `page_n`, `page_n_of_total` or `n_of_total`. `start` is 1 to 9999. `skip_first`
leaves the first page unnumbered.

`watermark-pdf` options: `layout` is `diagonal` or `horizontal`, `size` is `small`, `medium` or `large`, and `color`
is `grey`, `red` or `blue`.

Invalid page lists return `400 invalid_range`.

### Conversion tools

| Route | Body | Result |
| --- | --- | --- |
| `pdf-to-images` | `file_id`, `format` (`jpg`, `png`), `dpi` (72, 150, 300), `pages` (optional, default all) | One image, or `<name>-images.zip` for several pages. Maximum 100 pages per run (`too_many_pages_for_export`) |
| `images-to-pdf` | `file_ids` (1 to 20 images, in order), `page_size` (`image`, `a4`) | One PDF, one image per page |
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

### `GET /api/tools/ocr-languages`
Lists the languages installed for text recognition: `{ "languages": [ { "code": "eng", "name": "English" } ] }`.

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

### `GET /api/tools/pdf-metadata/{file_id}`
Returns the current `title`, `author`, `subject` and `keywords` of an uploaded PDF.

## System

### `GET /health`
Returns `{ "status": "ok", "app": "…", "environment": "…", "ai_provider": "…" }`.