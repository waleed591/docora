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

Request validation errors (wrong field types, values out of range) return `422` from FastAPI's validator.

## Uploads

### `POST /api/uploads`
Multipart form with one field, `file`. Accepts PDF, PNG, JPEG, WebP and modern Office files (.docx, .xlsx, .pptx),
identified by content, not extension.
Returns `201`:

```json
{ "id": "…32 hex characters…", "name": "report.pdf", "size": 12345, "kind": "pdf", "pages": 3 }
```

`kind` is `pdf`, `png`, `jpeg`, `webp`, `docx`, `xlsx` or `pptx`. `pages` is set for PDFs only.
Errors: `file_empty`, `file_too_large` (413), `unsupported_type` (415), `pdf_encrypted`, `pdf_damaged`, `pdf_empty`,
`pdf_too_many_pages`, `image_damaged`, `image_too_large`.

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
`status` is `queued`, `running`, `succeeded` or `failed`. `download_url` is set only when the job succeeded.
When a job fails, `error_code` and `error_message` describe why.

### `GET /api/jobs/{job_id}/download`
Returns the result file (PDF, image, ZIP or plain text, depending on the tool). `409 job_not_ready` if the job has not succeeded. `404` if the job or file has expired.

## Tools

All tool routes are `POST /api/tools/<name>` with a JSON body and return a job. Page lists use the format
`1-3, 5, 8-10`. Wrong file kinds return `400 wrong_file_type`. Unknown or expired files return `404 file_not_found`.

| Route | Body | Result |
| --- | --- | --- |
| `merge-pdf` | `file_ids` (2 to 20 PDFs, in order) | one PDF |
| `split-pdf` | `file_id`, `mode` (`ranges` or `each`), `ranges` (required for `ranges`) | PDF, or ZIP for several parts |
| `compress-pdf` | `file_id`, `level` (`low`, `recommended`, `strong`) | PDF. Fails with `already_optimised` if it cannot get smaller |
| `pdf-to-images` | `file_id`, `format` (`jpg`, `png`), `dpi` (72, 150, 300), `pages` (optional) | image, or ZIP for several pages. Maximum 100 pages per run |
| `images-to-pdf` | `file_ids` (1 to 20 images, in order), `page_size` (`image`, `a4`) | one PDF |
| `convert-image` | `file_ids` (1 to 20 images), `target` (`jpeg`, `png`, `webp`), `quality` (40 to 100) | image, or ZIP for several |
| `rotate-pdf` | `file_id`, `angle` (90, 180, 270), `pages` (optional, default all) | PDF |
| `delete-pages` | `file_id`, `pages` | PDF. `no_pages_left` if every page would go |
| `extract-pages` | `file_id`, `pages` | PDF, pages in document order |
| `reorder-pages` | `file_id`, `order` (every page exactly once; `5-1` runs backwards) | PDF. `invalid_order` if pages are missing or repeated |
| `page-numbers` | `file_id`, `position`, `format`, `start`, `skip_first` | PDF |
| `watermark-pdf` | `file_id`, `text` (up to 60 Latin characters), `layout`, `size`, `color`, `opacity` (10 to 100) | PDF. `unsupported_characters` for other scripts |
| `protect-pdf` | `file_id`, `password` (4 to 128 characters) | AES-256 encrypted PDF |
| `unlock-pdf` | `file_id` (from `/api/uploads/locked`), `password` | PDF. Job fails with `wrong_password` if incorrect |
| `pdf-metadata` | `file_id`, `title`, `author`, `subject`, `keywords` (blank clears a field) | PDF |

`page-numbers` options: `position` is `bottom-left`, `bottom-center`, `bottom-right`, `top-left`, `top-center` or
`top-right`. `format` is `number`, `page_n`, `page_n_of_total` or `n_of_total`. `start` is 1 to 9999.

`watermark-pdf` options: `layout` is `diagonal` or `horizontal`, `size` is `small`, `medium` or `large`, and `color`
is `grey`, `red` or `blue`.

### `GET /api/tools/pdf-metadata/{file_id}`
Returns the current `title`, `author`, `subject` and `keywords` of an uploaded PDF.
### `GET /api/tools/ocr-languages`
Lists the languages installed for text recognition: `{ "languages": [ { "code": "eng", "name": "English" } ] }`.
Language values are Tesseract codes, and several can be joined with `+` (for example `eng+fra`, up to three).
Errors: `invalid_language` (400) for a language that isn't installed, `ocr_unavailable` (503) if Tesseract can't be found.
## System

### `GET /health`
Returns `{ "status": "ok", "app": "…", "environment": "…", "ai_provider": "…" }`.