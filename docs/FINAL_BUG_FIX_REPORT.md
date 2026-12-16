# Final Bug Fix Report

**Project:** Advocate Desk — Public Release remediation
**Scope:** Fix of the three confirmed Phase 21 defects (BUG-01, BUG-02, BUG-03) in the authorized staging copy, followed by build and browser/API verification. No other application features were added or redesigned.

---

## 1. Summary

| Bug | Description | Fix location | Status | Verification |
|---|---|---|---|---|
| BUG-01 | Damaged/invalid DOCX could hang the Word editor behind an endless loading overlay and leave **Save Draft** disabled; stored bad files were still served to the editor | `api/src/modules/documents/documents.service.ts`, `web/src/components/documents/WordEditor.tsx` | **FIXED** | Editor failure both at server rejection (400) and at corrupt bytes (200) resolved in 2.4 s / 13.0 s with a clear error message, no stuck overlay, Save Draft enabled/clickable with a friendly "not loaded" notice and **no** save request sent. Valid upload/edit/save/export flows still pass. |
| BUG-02 | Document upload accepted unsupported file types and trusted the browser MIME type | `api/src/modules/documents/documents.service.ts`, `web/src/app/dashboard/documents/new/page.tsx` | **FIXED** | 9 invalid upload cases rejected with HTTP 400/401 and user-friendly messages; 0 rejected files created document records; valid `.docx` (including `application/octet-stream`) stored with canonical DOCX MIME and `.docx` filename. |
| BUG-03 | Payment/receipt UI claimed an "Official tax invoice" was generated, which the product does not provide | `web/src/components/documents/WordEditor.tsx`, `web/src/app/dashboard/documents/page.tsx` | **FIXED** | Payment modal DOM contains no tax-invoice claim; wording now describes a payment reference. Receipt modal retitled **Payment Receipt** with an explicit "not a tax invoice" note. No invoice numbers, tax-compliance claims or invoicing module were added. |

---

## 2. BUG-01 — Corrupt DOCX / Editor Loading / Save Draft

### Root cause
- The Word editor only had success handlers. If SuperDoc failed to parse or load a document, `editorLoading` stayed true (overlay remained) and `editorReady` stayed false, which permanently disabled **Save Draft**.
- The backend served stored file bytes without re-validating them, so legacy invalid rows (for example an invalid `.docx` persisted by the old upload path) could still be returned to the editor.
- During verification an additional layout issue was found: once the error/loading overlay was shown, its absolute positioning was not constrained to the canvas and could intercept clicks on the toolbar **Save Draft** button. The canvas container now establishes a positioning context.

### Changes

**Backend — `api/src/modules/documents/documents.service.ts`**
- `getFileBuffer()` now validates the stored buffer with the DOCX validator before returning it. Invalid stored content is rejected with HTTP 400:
  > "This document file is damaged or is not a valid DOCX document, so it cannot be opened in the Word editor."
- Valid buffers are returned with the canonical DOCX MIME type.

**Frontend — `web/src/components/documents/WordEditor.tsx`**
- Added `failLoad(message)` which clears the watchdog timer, marks the load as failed, sets `editorReady = false`, `editorLoading = false` and records a clear error.
- Failure paths now call `failLoad`:
  - SuperDoc `onContentError` and `onException`,
  - `/file` fetch failure,
  - a 45-second watchdog if neither readiness signal nor an editor instance appears,
  - an exception during editor initialisation.
- Late "ready" callbacks are ignored after a failure so the editor cannot flicker back to a ready state.
- Added an in-canvas error panel ("Could not open this document…") with **Back to Documents** and **Try Again** actions. The loading overlay is rendered only while `editorLoading` is true.
- The canvas wrapper uses `position: relative` so overlays cover only the document canvas and do not block the toolbar.
- Autosave now requires `editorReady`.
- **Save Draft** disabled logic is now `saving || (!editorReady && !(error && !editorLoading))`: it is enabled after a failed load and clicking it calls `handleSave`, whose `!editorReady` guard sets a friendly message ("This document is not loaded in the editor, so there is nothing to save. Go back to Documents and try opening or uploading a valid .docx file.") and returns without sending any request.

### Verification evidence (final run, `verification/remediation/results/remediation-trace.json`)

| Scenario | Observed result |
|---|---|
| Editor `/file` endpoint returns 400 with the damaged-file message | Failure state reached in **2,399 ms**. Loading overlay absent; error panel present ("Could not open this document…"); **Save Draft visible and enabled**. Clicking Save Draft sent **no PATCH/PUT**; banner displayed "This document is not loaded in the editor, so there is nothing to save…"; **Back to Documents** link present. |
| Editor `/file` endpoint returns HTTP 200 but with corrupt DOCX bytes | SuperDoc failure surfaced after **13,037 ms** (well inside the 45 s watchdog, no indefinite loading). Loading overlay cleared; error alert shown ("Couldn't open document — The document source could not be prepared."); **Save Draft visible and enabled**; clicking it sent **no PATCH/PUT**. |
| Upload corrupt `.docx` from the UI | HTTP 400 with "The uploaded file is not a valid DOCX document…"; stayed on `/dashboard/documents/new`; editor did not open; banner message matched. |
| Stored previously-invalid document handling | `getFileBuffer` hardened as above; verified through the simulated 400 response path (the stored-buffer branch throws the same 400 message). |
| Regression: valid uploaded DOCX editing, saving and reopening | **PASS** — save 200, server DOCX contains the inserted test marker, reopened editor displays the marker, DOCX/PDF export succeed. |

---

## 3. BUG-02 — Upload Allowlist & Content Validation

### Root cause
- Upload validation relied on client-supplied filename/MIME assumptions and did not consistently verify that the bytes were a genuine DOCX package. Executables, PDFs and renamed files could reach storage and appear as uploaded documents.

### Changes

**Backend — `api/src/modules/documents/documents.service.ts` (`uploadDocument` / `assertUploadableDocx`)**
The server now validates before storing anything:
1. **Missing/empty upload** → HTTP 400 `Please choose a file`.
2. **Extension allowlist** (case-insensitive, original filename):
   - `.doc` → HTTP 400: "Legacy .doc files are not supported. Open the file in Microsoft Word and save it as a Word Document (.docx)."
   - anything other than `.docx` → HTTP 400: "Only DOCX documents (.docx) can be uploaded. This file type is not supported."
3. **MIME allowlist** (browser MIME is checked but never trusted on its own): empty string, `application/octet-stream`, the canonical DOCX MIME, `application/zip`, `application/x-zip-compressed`. Other values → HTTP 400: "The uploaded file type is not a supported DOCX document. Please upload a Microsoft Word (.docx) file."
4. **Actual content validation**: ZIP signature (`PK`) followed by the DOCX package validator requiring `word/document.xml`. Failures → HTTP 400: "The uploaded file is not a valid DOCX document. The file may be damaged or renamed; open it in Microsoft Word, save it as a .docx file and try again."
5. **Canonical storage** for valid files: stored MIME is always the canonical DOCX MIME; stored filename is normalised to `<basename>.docx`; rejected files create **no** database row and **no** stored file.

**Frontend — `web/src/app/dashboard/documents/new/page.tsx`**
- Upload field label changed to **Select DOCX File** and `accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"` added.
- Pre-submit client check blocks non-`.docx` files with: "Only Microsoft Word (.docx) documents can be uploaded. Please choose a .docx file."
- Server-side rejection responses are shown in the existing error banner; the page stays on `/dashboard/documents/new`.

### Verification evidence

**UI (final run)**

| Case | Result |
|---|---|
| Valid `.docx` via **Upload & Open** | HTTP 201, `isGenerated=false`, `paymentStatus=PAID`, `mimeType` canonical DOCX, stored key ends `.docx`, form `accept` and label verified, then editor opened with original content. |
| Corrupt `.docx` via UI | HTTP 400, banner shows server message, stayed on new page, editor not opened. |
| `.exe` via UI | Blocked client-side before any POST (`postSentToServer=false`), message shown, stayed on new page. |
| Empty `.docx` via UI | HTTP 400 "Please choose a file", banner shown, stayed on new page. |
| Documents created by rejected attempts | **0** (document count unchanged). |

**API validation matrix (final run)**

| Case | HTTP | Outcome / message |
|---|---|---|
| Corrupt `.docx` | 400 | "The uploaded file is not a valid DOCX document…" |
| `.exe` (`application/x-msdownload`) | 400 | "Only DOCX documents (.docx) can be uploaded. This file type is not supported." |
| `.pdf` (`application/pdf`) | 400 | "Only DOCX documents (.docx) can be uploaded. This file type is not supported." |
| Legacy `.doc` | 400 | "Legacy .doc files are not supported…" |
| Empty `.docx` (0 bytes) | 400 | "Please choose a file" |
| Executable bytes named `.docx` | 400 | "The uploaded file is not a valid DOCX document…" |
| ZIP archive without `word/document.xml` named `.docx` | 400 | "The uploaded file is not a valid DOCX document…" |
| Valid DOCX bytes with disallowed MIME (`application/x-msdownload`) | 400 | "The uploaded file type is not a supported DOCX document…" |
| Valid DOCX with generic `application/octet-stream` MIME | 201 | Accepted; stored MIME canonical DOCX; stored key ends `.docx`; `paymentStatus=PAID`; test document deleted (204) |
| Upload without authentication | 401 | Unauthorized |
| Net new documents from rejected cases | — | **0** (2 before, 2 after) |

---

## 4. BUG-03 — Unsupported "Official Tax Invoice" Claims

### Root cause
- Payment success/receipt text in the editor and documents page implied a tax invoice was issued. The product only records a payment confirmation and Razorpay payment/order IDs; it does not generate GST/tax invoices.

### Changes
- **`web/src/components/documents/WordEditor.tsx`** — payment modal footer now reads:
  > "Instant Razorpay verification · Payment ID and Order ID are shown as your payment reference"
  The tax-invoice claim was removed. No invoice number is invented or displayed.
- **`web/src/app/dashboard/documents/page.tsx`** — payment receipt modal:
  - Title changed to **Payment Receipt**.
  - Footer added: "Payment confirmation record only. This is not a tax invoice."
- No invoicing module, invoice number generation, tax rate logic or tax-compliance wording was added. Remaining "Official" strings refer to legal-library source attribution or the existing "Official Legal Document Download" header, not to invoices or tax compliance.

### Verification evidence
- Payment modal was opened in a real browser against an unpaid generated document: modal text contains the payment-reference wording, contains a **Pay** button, and `containsTaxInvoiceClaim` = **false**.
- Receipt modal wording was verified by source/markup review (`Payment Receipt` title + "Payment confirmation record only. This is not a tax invoice."). Because no Razorpay keys are configured, no successful payment can be created in this environment, so the receipt modal was not opened at runtime with a real successful payment (see readiness report — NOT TESTED for the positive payment path).

---

## 5. Regression Confirmation After Fixes

Final verification run (from the renamed release root, against production-style builds) completed with `fatal: none`:

- Valid DOCX upload, editor load, edit, **Save Draft (PATCH 200)**, server DOCX marker check, list refresh, reopen, DOCX export, PDF export, preview API/modal, versions modal (v2 "Saved from editor") and direct retrieval checks all **PASS**.
- Payment-required restrictions: download DOCX, download PDF and direct PDF endpoint all returned **402** with the "locked — pay ₹10.00 once to unlock both" message; document status `UNPAID`, `downloadUnlocked=false`; order attempt returned **503** "Razorpay is not configured…" and the modal displayed the configuration error; no payment or unlock occurred.
- Regressions: documents listing/purchases tab, global search, clients, cases, dashboard, purchases page/filter — **PASS**; auth guard, wrong-password 401 ("Invalid credentials", no token), logout, token clearing and valid login — **PASS**.
- Console: 0 uncaught page errors. The 5 recorded HTTP error responses are the expected negative/error-path responses (order 503, two rejected uploads 400, simulated `/file` 400, wrong-password 401) plus SuperDoc's logged source-load error for the deliberately corrupt-bytes simulation; 2 aborted Next.js RSC prefetches occurred on navigation. No unexpected application errors were observed.

Full result data: `verification/remediation/results/remediation-trace.json` (internal QA evidence, excluded from public release).
