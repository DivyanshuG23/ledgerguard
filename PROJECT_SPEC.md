# LedgerGuard — GST & Invoice Audit Copilot (India)

> **Document Type:** Master System Design, Product Requirements & Technical Architecture Spec  
> **Target Audience:** Indian MSMEs, Wholesalers, Accounting Teams & Chartered Accountant (CA) Firms  
> **Architecture Style:** Hybrid AI (Multimodal Extraction) + Deterministic Rules Engine (Pure TypeScript)  
> **Deployment Budget:** ₹0 Free-Tier Compatible (Local / Vercel + MongoDB Atlas + Google AI Studio)

---

## 1. Product Vision & Real-World Problem Statement

Indian small businesses, distributors, and CA firms process hundreds of vendor bills every month across messy PDFs, WhatsApp photos, and faded thermal receipts. Manual verification against GST rules and Tally/bank records is slow, error-prone, and leads to:
- **Blocked Input Tax Credit (ITC)** due to invalid/cancelled vendor GSTINs or wrong tax types (IGST vs CGST/SGST).
- **Duplicate bill booking** across months or branches.
- **GST Department Scrutiny Notices** (e.g., ASMT-10 / DRC-01) caused by tax math mismatches or time-barred invoices.

### Core Philosophy: Hybrid AI + Deterministic Architecture
1. **AI Layer (Untrusted Parser — Extraction Only):** Gemini Multimodal API (`@google/genai`) converts unstructured PDFs and images into structured JSON using native `responseSchema` + Zod validation.
2. **Deterministic Audit Engine (Source of Truth — Audit Only):** Pure, side-effect-free TypeScript functions verify GSTIN checksums, tax arithmetic, state-code logic, duplicates, and bank sheet matches. **LLMs never decide whether an invoice passes or fails an audit.**
3. **Human-in-the-Loop Copilot:** Accountants review flagged bills in a split-screen inspector alongside the original document and can apply audited manual overrides with notes.

### Audit Status Classification
- **`GREEN` (Verified):** Zero errors or warnings; ready for accounting/Tally entry.
- **`YELLOW` (Review Needed):** Non-fatal warnings (missing optional/critical metadata, low extraction confidence, stale/future date, inter-state review).
- **`RED` (Flagged / Discrepancy):** Hard compliance/math/duplicate failure (exact duplicate file, duplicate invoice number for vendor, invalid GSTIN, tax math mismatch, CGST/SGST/IGST conflict, bank payment mismatch).

> **Compliance Disclaimer:** LedgerGuard is an automated pre-audit copilot designed to assist accountants and CAs. Final GST filing and tax sign-off remain the responsibility of a qualified accounting professional.

---

## 2. Real-World Visual Theme & Design System (CA Cockpit)

LedgerGuard uses a high-trust, distraction-free **Indian FinTech / Ledger Cockpit** aesthetic (inspired by Linear, Stripe Dashboard, RazorpayX, and modern accounting terminals) engineered to **Senior Frontend** standards:
- **Color Palette (Light-First High Contrast, WCAG AA):**
  - Canvas Background: `#F8FAFC` (Slate 50)
  - Sidebar / Chrome Surface: `#FFFFFF` / `#F1F5F9` with crisp `1px solid #E2E8F0` hairline dividers
  - Card / Ledger Surface: `#FFFFFF` with subtle elevation and zero visual clutter
  - Primary Brand / Action: `#0F172A` (Deep Ink Navy) & `#1D4ED8` (Trust Blue accents)
  - Semantic Audit Status Tokens:
    - `GREEN` (Verified): `#059669` text on `#ECFDF5` surface (`#A7F3D0` border)
    - `YELLOW` (Review Needed): `#D97706` text on `#FFFBEB` surface (`#FDE68A` border)
    - `RED` (Flagged): `#DC2626` text on `#FEF2F2` surface (`#FECACA` border)
- **Typography & Ledger Precision:**
  - UI & Headings: `Inter` / `Plus Jakarta Sans`
  - Currency, GSTINs, Invoice Numbers & SHA-256 Hashes: `JetBrains Mono` / monospace with `font-variant-numeric: tabular-nums` so columns of `₹` amounts align vertically like an accounting ledger.
  - **INR Formatting:** Standard Indian numbering (`₹1,24,500.00` via `en-IN` locale).
- **Senior Frontend Engineering Standards:**
  - **Zero-CLS Layout & Real States:** Dedicated skeleton loaders, informative empty states with direct CTAs, optimistic/live progress feedback, and error boundaries on every route.
  - **Reusable Design Primitives:** Typed `Button`, `StatusBadge`, `KpiCard`, `DataTable`, `EmptyState`, `Skeleton`, and `CopyChip` (1-click GSTIN / Invoice # copy).
  - **Split-Screen Document Ergonomics:** Side-by-side 50/50 desktop workspace — left pane supports PDF preview and **image zoom / rotate** for crooked WhatsApp bill photos; right pane shows inline `Expected vs Actual ₹` discrepancy diffs directly beside editable fields.
  - **Accessibility & Speed:** Semantic HTML (`<table>`, `<dialog>`, keyboard focus rings, ARIA labels), sticky table headers, and client-side debounced search.

---

## 3. Tech Stack (Conflict-Free Unified Architecture)

| Layer | Technology | Rationale |
|---|---|---|
| **Frontend & UI** | Next.js (App Router), React, TypeScript, Tailwind CSS | Single full-stack codebase, SSR/RSC support, clean routing |
| **Backend API** | Next.js Route Handlers (`app/api/.../route.ts`) | Native Web `FormData` upload handling (replaces Express + `multer` conflict) |
| **Database** | MongoDB + Mongoose | Flexible document storage for extracted JSON + fast compound indexing |
| **Validation** | Zod + Gemini `responseSchema` | Double runtime boundary so malformed AI JSON never enters audit logic |
| **AI / OCR** | `@google/genai` (`gemini-2.5-flash`) | Native PDF + JPEG/PNG multimodal extraction with free-tier support |
| **Auth & Security** | `jose` (HTTP-only JWT cookies) + `bcryptjs` | Stateless, Edge-compatible session auth with RBAC (`admin` / `accountant`) |
| **File Storage** | Pluggable `StorageProvider` (`LocalDiskStorage` in Phase 1) | Local disk for dev/VPS, swappable to S3/R2/Supabase without changing business logic |
| **Exports & Sheets** | `exceljs` | Multi-sheet `.xlsx` CA Audit Reports + `.csv` + Bank/Tally sheet parsing |
| **Testing** | `vitest` | Fast unit & integration tests for deterministic GST rules, checksums, and schemas |

---

## 4. System Architecture & End-to-End Pipeline

```text
[Client Bulk Upload Queue (Concurrency = 2-3)]
        │  1 file per HTTP request (live per-file UI progress)
        ▼
[POST /api/audit-runs/:id/invoices]
        │
        ├──► 1. Auth & Ownership Check + File Validation (PDF/JPG/PNG, <= 10 MB)
        ├──► 2. SHA-256 Hasher (lib/audit/hasher.ts)
        │          │
        │          ├──[Hash exists for userId?]──► YES: Create Invoice flagged RED (DUPLICATE_FILE)
        │          │                                  (Zero Gemini API cost, links original invoice!)
        │          ▼ NO
        ├──► 3. Save Binary via StorageProvider (storageKey)
        ├──► 4. Gemini Multimodal Extraction (lib/ai/extractor.ts)
        │          ├── Strict JSON responseSchema
        │          ├── Validate with Zod (lib/schemas/invoice.zod.ts)
        │          └── On failure: 1 automatic retry -> fallback to YELLOW (manual review)
        ├──► 5. DB Duplicate Lookup Context (vendorGstin + normalizedInvoiceNumber)
        ├──► 6. Pure Deterministic Rules Engine (lib/audit/rulesEngine.ts)
        ├──► 7. Persist Invoice + Atomically Recalculate AuditRun Summary Counters
        ▼
[UI: Live Status Badge + Audit Report Table + Split-Screen Inspector + Excel Export]
```

### Why Per-File Concurrent Queue Instead of Single Massive Upload?
- Uploading 30 PDFs in one HTTP call risks request timeouts and Gemini rate-limit spikes.
- Calling `POST /api/audit-runs/:id/invoices` with a client concurrency pool of **2–3 files** provides:
  - True per-file progress (`Queued → Uploading → Extracting → Auditing → Done / Failed`)
  - Partial failure isolation (1 corrupt PDF does not fail the other 29 bills)
  - Zero Redis/BullMQ infrastructure needed in Phase 1.

---

## 5. Database Schema (MongoDB / Mongoose)

### 5.1 `users`
- `name`: `string` (required)
- `email`: `string` (required, unique, lowercase)
- `passwordHash`: `string` (required)
- `role`: `'admin' | 'accountant'` (default `'accountant'`)
- `businessName`: `string`
- `businessGstin`: `string | null` (validated GSTIN of the user's business/client for intra vs inter-state checks)
- `createdAt`, `updatedAt`

### 5.2 `audit_runs`
- `userId`: `ObjectId` (ref `User`, indexed)
- `title`: `string` (e.g., `"Dec 2026 Vendor Bills"`)
- `financialPeriod`: `string` (e.g., `"2026-12"`, optional)
- `businessGstinSnapshot`: `string | null`
- `totalInvoices`: `number` (default `0`)
- `verifiedCount`: `number` (default `0`)
- `warningCount`: `number` (default `0`)
- `flaggedCount`: `number` (default `0`)
- `totalTaxableAmount`: `number` (default `0`)
- `totalGstAmount`: `number` (default `0`)
- `totalDiscrepancyAmount`: `number` (default `0`)
- `status`: `'draft' | 'processing' | 'completed' | 'completed_with_errors'`
- `reconciliationSummary`: `{ uploadedSheetName?: string, matchedCount: number, mismatchCount: number, unmatchedCount: number }`
- `createdAt`, `updatedAt`

### 5.3 `invoices`
- `userId`: `ObjectId` (ref `User`, required)
- `auditRunId`: `ObjectId` (ref `AuditRun`, required)
- `fileName`: `string`
- `mimeType`: `string`
- `fileSizeBytes`: `number`
- `storageKey`: `string` (served securely via `/api/files/[invoiceId]`, never exposed statically)
- `fileHash`: `string` (SHA-256 hex)
- `extractedData`:
  - `vendorName`: `string | null`
  - `vendorGstin`: `string | null` (uppercase trimmed)
  - `invoiceNumber`: `string | null`
  - `normalizedInvoiceNumber`: `string | null` (uppercase, whitespace-collapsed for reliable matching)
  - `invoiceDate`: `Date | null`
  - `placeOfSupplyStateCode`: `string | null` (2-digit GST state code if printed)
  - `taxableAmount`: `number`
  - `cgst`: `number`
  - `sgst`: `number`
  - `igst`: `number`
  - `cess`: `number`
  - `roundOff`: `number` (positive or negative rounding adjustment)
  - `totalAmount`: `number`
  - `gstRate`: `number | null` (e.g. `5, 12, 18, 28`, nullable for multi-rate bills)
  - `lineItems`: `Array<{ description: string, hsnSac?: string | null, quantity?: number | null, taxableValue: number, gstRate?: number | null, taxAmount?: number | null }>`
- `aiMeta`:
  - `model`: `string`
  - `confidenceScore`: `number` (`0–100`)
  - `extractionWarnings`: `string[]`
  - `retryCount`: `number`
  - `fallbackTriggered`: `boolean`
  - `rawResponse`: `Record<string, unknown> | null`
- `auditStatus`: `'GREEN' | 'YELLOW' | 'RED'`
- `flags`: `Array<{ code: string, severity: 'WARNING' | 'ERROR', message: string, field?: string, expectedValue?: number | string, actualValue?: number | string, discrepancyAmount?: number }>`
- `reconciliation`:
  - `status`: `'UNCHECKED' | 'MATCHED' | 'AMOUNT_MISMATCH' | 'NOT_FOUND_IN_SHEET'`
  - `sheetReference`: `string | null`
  - `sheetAmount`: `number | null`
  - `differenceAmount`: `number`
- `manualOverride`:
  - `isOverridden`: `boolean` (default `false`)
  - `overriddenBy`: `ObjectId | null`
  - `overriddenAt`: `Date | null`
  - `notes`: `string`
- `createdAt`, `updatedAt`

### Critical Index Strategy (Important!)
1. `{ auditRunId: 1, auditStatus: 1 }` — Fast audit table filtering.
2. `{ userId: 1, fileHash: 1 }` — **Non-unique** index for instant duplicate file detection (must be non-unique so duplicate uploads can be persisted and flagged as `RED` inside the new run).
3. `{ userId: 1, "extractedData.vendorGstin": 1, "extractedData.normalizedInvoiceNumber": 1 }` — **Non-unique** index for logical duplicate detection (avoids `E11000` crashes on duplicate bills or `vendorGstin: null`).

---

## 6. Deterministic Audit Rules Engine (`lib/audit/rulesEngine.ts`)

All rules execute as **pure TypeScript functions** accepting `(invoiceInput, auditContext)` so they are 100% deterministic and unit-testable without MongoDB or Gemini.

| Rule Code | Severity | Status | Deterministic Check |
|---|---|---|---|
| `DUPLICATE_FILE` | `ERROR` | `RED` | `fileHash` matches an existing invoice for `userId` (excluding current `invoiceId`). |
| `DUPLICATE_INVOICE` | `ERROR` | `RED` | Non-null `vendorGstin` + `normalizedInvoiceNumber` matches an existing invoice for `userId`. |
| `INVALID_GSTIN` | `ERROR` | `RED` | Regex `/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/` **+** valid state code **+** official **Mod-36 15th-character checksum** verification. |
| `TAX_MATH_MISMATCH` | `ERROR` | `RED` | Checks `|(taxableAmount + cgst + sgst + igst + cess + roundOff) - totalAmount| <= 1.00` (±₹1 rounding tolerance). Records exact `discrepancyAmount`. |
| `TAX_TYPE_CONFLICT` | `ERROR` | `RED` | (a) Both `(cgst + sgst) > 0` and `igst > 0` on the same invoice; OR (b) `|cgst - sgst| > 0.50` when intra-state GST is charged. |
| `STATE_TAX_CONFLICT` | `WARNING` | `YELLOW` | When both `businessGstin` and `vendorGstin` are valid: flags if same-state vendor charges `IGST > 0` or different-state vendor charges `CGST/SGST > 0` (flagged as `YELLOW` for Place-of-Supply check). |
| `GST_RATE_DEVIATION` | `WARNING` | `YELLOW` | When single `gstRate` is present and `taxableAmount > 0`, checks if `(cgst + sgst + igst)` differs from `taxableAmount * gstRate / 100` by more than `₹2` (catches OCR rate/tax errors). |
| `MISSING_CRITICAL_FIELD` | `WARNING` | `YELLOW` | Missing `vendorName`, `vendorGstin`, `invoiceNumber`, or `invoiceDate`. |
| `DATE_ANOMALY` | `WARNING` | `YELLOW` | `invoiceDate` is in the future or older than 18 months (ITC Section 16(4) risk). |
| `LOW_AI_CONFIDENCE` | `WARNING` | `YELLOW` | `confidenceScore < 75` or Zod schema fallback triggered. |
| `PAYMENT_MISMATCH` | `ERROR` | `RED` | Reconciled bank/Tally sheet amount differs from `totalAmount` by `> ₹1.00`. |

**Final Status Resolution:**
- Any `ERROR` flag → `RED`
- Else any `WARNING` flag → `YELLOW`
- Else → `GREEN`

---

## 7. REST API Endpoints (`app/api/...`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | DB connectivity & environment readiness check |
| `POST` | `/api/auth/register` | Create account + set HTTP-only JWT cookie |
| `POST` | `/api/auth/login` | Authenticate user + set HTTP-only JWT cookie |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `GET/PATCH` | `/api/auth/me` | Get/update user profile (`businessName`, `businessGstin`) |
| `POST` | `/api/audit-runs` | Create a new audit session |
| `GET` | `/api/audit-runs` | List user's audit runs with KPI aggregates |
| `GET` | `/api/audit-runs/[id]` | Get audit run summary + filtered/searchable invoices |
| `POST` | `/api/audit-runs/[id]/invoices` | Upload & process 1 invoice (Hash → Storage → Gemini → Zod → Rules → DB) |
| `POST` | `/api/audit-runs/[id]/reconcile` | Upload Bank/Tally `.csv`/`.xlsx` and run payment matching |
| `GET` | `/api/audit-runs/[id]/export` | Download `.xlsx` (multi-sheet CA report) or `.csv` |
| `GET` | `/api/invoices/[id]` | Fetch single invoice, flags, reconciliation & raw metadata |
| `PATCH` | `/api/invoices/[id]` | Manual edit/override by accountant, re-run deterministic rules, recalculate `AuditRun` stats |
| `GET` | `/api/files/[invoiceId]` | Ownership-verified streaming of original PDF/image for Split-Screen Inspector |

---

## 8. Key UI Pages (Next.js App Router)

1. **`/` — CA Compliance Dashboard:**
   - Top KPI cards: Total Bills Audited, Verified (`GREEN`), Review Needed (`YELLOW`), Flagged (`RED`), Total Discrepancy (`₹` formatted).
   - Recent Audit Runs table with quick status bars and direct links.
   - Workspace Business GSTIN quick-badge / profile prompt.
2. **`/upload` — Bulk Upload & Live Processing Queue:**
   - Audit Run title & period input (or append to existing run).
   - Multi-file drag-and-drop zone (PDF, JPG, PNG).
   - Per-file real-time progress pipeline (`Queued → Hashing → Extracting → Auditing → GREEN/YELLOW/RED`).
3. **`/audit/[id]` — Audit Run Report & Reconciliation:**
   - Run KPI bar + Filter tabs (`All | Green | Yellow | Red`).
   - Search by Vendor Name, GSTIN, or Invoice Number.
   - Bank/Tally Sheet Reconciliation uploader modal.
   - One-click **Export to Excel (`.xlsx`) / CSV**.
4. **`/invoices/[id]` — Split-Screen Invoice Inspector:**
   - **Left Pane:** Embedded PDF viewer / high-zoom image preview of the original bill.
   - **Right Pane:** Deterministic Flag Breakdown (showing exact `Expected ₹` vs `Actual ₹` discrepancy), editable extracted fields, and Manual Override + Accountant Notes form.
5. **`/login` & `/register` — Auth Screens:**
   - Clean corporate onboarding with optional Business GSTIN setup (plus demo workspace mode for frictionless local evaluation).

---

## 9. Recommended Folder Structure

```text
LedgerGuard/
├── PROJECT_SPEC.md
├── vitest.config.ts
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                         # Dashboard
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── upload/page.tsx                  # Bulk Upload Queue
│   │   ├── audit/[id]/page.tsx              # Audit Table, Filters, Reconcile & Export
│   │   ├── invoices/[id]/page.tsx           # Split-Screen Inspector
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── auth/{login,register,logout,me}/route.ts
│   │       ├── audit-runs/route.ts
│   │       ├── audit-runs/[id]/route.ts
│   │       ├── audit-runs/[id]/invoices/route.ts
│   │       ├── audit-runs/[id]/reconcile/route.ts
│   │       ├── audit-runs/[id]/export/route.ts
│   │       ├── invoices/[id]/route.ts
│   │       └── files/[invoiceId]/route.ts
│   ├── components/
│   │   ├── layout/AppShell.tsx
│   │   ├── dashboard/{KpiCards,RecentRunsTable}.tsx
│   │   ├── upload/BulkUploadQueue.tsx
│   │   ├── audit/{FlagBadge,InvoiceTable,ReconcileModal}.tsx
│   │   └── inspector/{DocumentPreview,OverrideForm}.tsx
│   ├── lib/
│   │   ├── env.ts                           # Typed env loader
│   │   ├── db.ts                            # Cached Mongoose connection
│   │   ├── auth.ts                          # JWT cookie + password helpers
│   │   ├── format.ts                        # INR currency & Indian date helpers
│   │   ├── schemas/
│   │   │   ├── invoice.zod.ts               # Strict AI + API Zod schemas
│   │   │   └── api.zod.ts                   # Auth / AuditRun / Override schemas
│   │   ├── audit/
│   │   │   ├── hasher.ts                    # SHA-256 hashing
│   │   │   ├── gstin.ts                     # Regex + State code + Mod-36 checksum
│   │   │   ├── rulesEngine.ts               # Pure deterministic audit engine
│   │   │   ├── reconcile.ts                 # Bank/Tally sheet matching engine
│   │   │   └── __tests__/                   # Vitest unit test suite
│   │   ├── ai/
│   │   │   └── extractor.ts                 # Gemini multimodal structured extractor
│   │   ├── storage/
│   │   │   └── storageProvider.ts           # Pluggable LocalDiskStorage
│   │   └── export/
│   │       └── excel.ts                     # Multi-sheet Excel/CSV generator
│   └── models/
│       ├── User.ts
│       ├── AuditRun.ts
│       └── Invoice.ts
└── storage/uploads/                         # Git-ignored local invoice binaries
```

---

## 10. Google-Standard Engineering Guardrails & 16-Day (8-Phase) Roadmap

We intentionally avoid rushing all features in one pass. Every phase below is scoped for **2 days of disciplined engineering** and ends with a strict **Quality Gate** before moving forward.

### Engineering Standards (Non-Negotiable)
- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, zero unjustified `any`.
- **Clean Error Contracts:** Standardized API error envelope (`{ error: { code, message, details? } }`) with proper HTTP status codes (`400`, `401`, `403`, `404`, `409`, `413`, `422`, `500`).
- **Testability by Design:** Business logic, GST rules, and reconciliation are pure functions decoupled from MongoDB and Gemini so unit tests run offline in milliseconds.
- **Security by Default:** Magic-byte/MIME validation, path-traversal guards, HTTP-only JWT cookies, and strict `userId` ownership scoping on every read/write/file route.
- **Phase Exit Rule:** No phase is marked complete until `npx tsc --noEmit`, `npm run lint`, and `npm run test` pass cleanly.

---

### Phase 1 (Days 1–2): Project Bootstrap, Tooling & Guardrails
- Initialize Next.js (App Router, TypeScript, Tailwind CSS) with strict `tsconfig.json`.
- Configure ESLint, Vitest (`vitest.config.ts`), path aliases (`@/`), `.env.example`, and typed runtime env loader (`lib/env.ts`).
- Build `GET /api/health` and foundational FinTech design tokens (`globals.css`, `lib/format.ts` for INR & Indian dates).
- **Quality Gate:** Clean `tsc --noEmit`, `lint`, `vitest`, and `next build` on bootstrap.

### Phase 2 (Days 3–4): Domain Schemas & MongoDB Data Layer
- Implement cached Mongoose connection (`lib/db.ts`) safe for Next.js hot-reload/serverless reuse.
- Implement `User`, `AuditRun`, and `Invoice` Mongoose models with verified **non-unique** duplicate lookup indexes.
- Implement strict Zod runtime schemas (`lib/schemas/invoice.zod.ts`, `lib/schemas/api.zod.ts`).
- **Quality Gate:** Comprehensive Zod schema unit tests (valid bills, null GSTIN, multi-rate line items, malformed numbers/dates).

### Phase 3 (Days 5–6): Deterministic GST Audit Engine (Core IP)
- Implement `lib/audit/hasher.ts` (SHA-256) and `lib/audit/gstin.ts` (regex + valid Indian state codes + official **Mod-36 15th-char checksum**).
- Implement pure `lib/audit/rulesEngine.ts` covering all 11 audit rules (`DUPLICATE_FILE`, `DUPLICATE_INVOICE`, `INVALID_GSTIN`, `TAX_MATH_MISMATCH`, `TAX_TYPE_CONFLICT`, `STATE_TAX_CONFLICT`, `GST_RATE_DEVIATION`, `MISSING_CRITICAL_FIELD`, `DATE_ANOMALY`, `LOW_AI_CONFIDENCE`, `PAYMENT_MISMATCH`).
- **Quality Gate:** Exhaustive Vitest unit test suite covering boundary rounding (`±₹1.00`), CGST/SGST equality (`±₹0.50`), GSTIN checksum typos, intra/inter-state rules, and status precedence (`RED > YELLOW > GREEN`).

### Phase 4 (Days 7–8): Auth, RBAC & Secure File Storage Layer
- Implement password hashing (`bcryptjs`) and HTTP-only signed JWT cookies (`jose`) in `lib/auth.ts`.
- Build `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` + route auth guard helper.
- Implement `StorageProvider` (`LocalDiskStorage`) with MIME/magic-byte check (PDF/JPG/PNG), 10 MB limit, and path-traversal protection + secure `GET /api/files/[invoiceId]`.
- **Quality Gate:** Tests verifying auth cookie issuance, cross-user isolation (`403`/`404`), and rejection of invalid/oversized uploads.

### Phase 5 (Days 9–10): Gemini Multimodal Extraction & Resilience Layer
- Implement `lib/ai/extractor.ts` using `@google/genai` with strict JSON `responseSchema` tailored for Indian GST bills (including `roundOff`, `cess`, `placeOfSupply`, `lineItems`).
- Implement Zod validation + 1 structured error-feedback retry + deterministic `YELLOW` manual-review fallback when extraction fails.
- Wrap extractor behind a clean interface for deterministic offline mocking in tests.
- **Quality Gate:** Unit tests with mocked Gemini outputs (clean bill, missing GSTIN, bad JSON -> retry success, persistent bad JSON -> `YELLOW` fallback).

### Phase 6 (Days 11–12): Backend Audit Pipeline & Override APIs
- Implement `/api/audit-runs` (`GET`, `POST`) and `/api/audit-runs/[id]` (`GET` with status/search filters).
- Implement `POST /api/audit-runs/[id]/invoices`: Hash → `DUPLICATE_FILE` zero-AI fast-path → Storage → Gemini → Logical Duplicate DB context → `rulesEngine` → Persist → Atomic `AuditRun` stats recalculation.
- Implement `GET/PATCH /api/invoices/[id]` for accountant manual edits/overrides with automatic rule re-evaluation and `AuditRun` summary sync.
- **Quality Gate:** Pipeline integration tests verifying zero-AI duplicate shortcut, atomic counter consistency, and override recalculation.

### Phase 7 (Days 13–14): Real-World CA Cockpit UI (Senior Frontend Execution)
- Build reusable UI design primitives (`components/ui/*`: `StatusBadge`, `KpiCard`, `CopyChip`, `Skeleton`, `EmptyState`, `Toast`) and responsive `AppShell` (240px desktop sidebar + mobile drawer + compliance disclaimer footer).
- Build `/login`, `/register`, and Workspace `businessGstin` settings bar.
- Build Dashboard (`/`) with KPI summary cards, discrepancy breakdown, and Recent Audit Runs ledger table.
- Build Bulk Upload (`/upload`) with drag-and-drop zone, file-size/type pre-checks, and concurrent 2–3 file upload queue showing live per-file state (`Queued → Hashing → Extracting → Auditing → Done`).
- Build Audit Report (`/audit/[id]`) with `All | Green | Yellow | Red` filter tabs, debounced vendor/GSTIN/invoice search, sticky table headers, and tabular `₹` columns.
- Build Split-Screen Invoice Inspector (`/invoices/[id]`) with interactive left-pane PDF/Image viewer (zoom + rotate for crooked bill photos) and right-pane flag diff cards (`Expected ₹` vs `Actual ₹`) + Manual Override & Notes form.
- **Quality Gate:** Full responsive check (desktop + tablet/mobile), keyboard/accessibility audit, loading/empty/error states verified, zero hydration/console/TypeScript/lint/build errors.

### Phase 8 (Days 15–16): Bank/Tally Reconciliation, Excel Export & Hardening
- Implement `lib/audit/reconcile.ts` + `POST /api/audit-runs/[id]/reconcile` for CSV/XLSX payment matching.
- Implement `lib/export/excel.ts` + `GET /api/audit-runs/[id]/export` (Summary + Detailed Audit + Flagged Action Items + Tally-ready rows).
- Final security review, edge-case hardening, `README.md` with ₹0 deployment guide, and full regression check (`tsc`, `lint`, `vitest`, `next build`).
- **Quality Gate:** Complete end-to-end verification and production release checklist sign-off.

