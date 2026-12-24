# LedgerGuard — AI-Assisted GST & MSME Compliance Audit Copilot

> Hybrid **AI Extraction + Pure TypeScript Deterministic Audit Engine** workstation built for Indian MSMEs, wholesalers, and Chartered Accountant (CA) practices — covering GST arithmetic, Mod-36 GSTIN verification, GSTR-2B ITC matching, NIC Signed E-Invoice QR anti-tamper guards, MSME Section 43B(h) 45-day payment traps, Reverse Charge (RCM Sec 9(3)), and Tally Prime XML export.

[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict%205.8-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Next.js 15](https://img.shields.io/badge/Next.js-15%20App%20Router-000000?logo=nextdotjs)](package.json)
[![Vitest](https://img.shields.io/badge/Tests-Vitest%20111%2B-6E9F18?logo=vitest&logoColor=white)](vitest.config.ts)

---

## Why Hybrid Architecture? (Core Engineering Thesis)

LLMs excel at extracting unstructured Indian tax bills (rotated scans, diverse layouts, varied fonts), **but cannot be trusted to perform tax math, checksums, or statutory compliance verdicts** because hallucinations cause silent financial liability.

LedgerGuard enforces a hard boundary:
- **AI Layer (Untrusted OCR Only — 4-Tier Fault-Tolerant Chain):**
  - **Tier 1 (Primary):** Google Gemini key pool (`GEMINI_API_KEY` / `GEMINI_API_KEYS`) + model waterfall (`gemini-3.5-flash-lite` -> `gemini-2.5-flash-lite` -> `gemini-2.5-flash`).
  - **Tier 2 (Backup):** **Groq (`GROQ_API_KEY`)** multimodal Vision (`image/jpeg`/`image/png`) & compressed digital PDF text fallback (`src/lib/ai/providerFallback.ts`).
  - **Tier 3 (Cross-Cloud Backup):** **Cloudflare Workers AI (`CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`)** Vision (`@cf/meta/llama-3.2-11b-vision-instruct`) & Llama 3.3 FP8 text fallback (+ optional **OpenRouter** Tier 4).
  - **Tier 4 (Zero-Crash Fallback):** If all external providers are unreachable/rate-limited, invoices persist cleanly as `YELLOW` (`LOW_AI_CONFIDENCE`) for Split-Screen manual verification without dropping uploaded bills.
  - Every provider output must pass strict **Zod runtime validation** (`src/lib/schemas/invoice.zod.ts`) with 1 automatic error-correction retry.
- **Deterministic Rules Layer (Pure TypeScript):** Every compliance verdict runs inside pure, database-free TypeScript (`src/lib/audit/rulesEngine.ts`) backed by automated unit tests.

```mermaid
flowchart LR
  U["Bulk PDF/Image / Magic Portal"] --> M["Magic-Byte Check + PDF Splitter (pdf-lib)"]
  M --> H["SHA-256 Pre-Hash Dedup"]
  H -->|Exact Match Found| R0["Short-Circuit RED (0 LLM Cost)"]
  H -->|Unique File| G["4-Tier AI Waterfall: Gemini -> Groq -> Cloudflare Workers AI -> Safe YELLOW"]
  G --> E["Deterministic 15-Rule Audit Engine (TS)"]
  E --> Q["NIC E-Invoice JWT / RS256 QR Check"]
  E --> C["MSME Sec 43B(h) & RCM Sec 9(3) Guard"]
  E --> DB[("MongoDB + GridFS Binary Storage")]
  DB --> UI["Split-Screen Inspector / GSTR-2B / Excel & Tally XML"]
```

---

## 15 Deterministic Audit Rules (`src/lib/audit/rulesEngine.ts`)

1. **`DUPLICATE_FILE` (`RED`)** — Pre-AI SHA-256 binary deduplication saves Gemini API cost and latency.
2. **`DUPLICATE_INVOICE` (`RED`)** — Compound logical check (`userId + vendorGstin + normalizedInvoiceNumber`).
3. **`INVALID_GSTIN` (`RED`)** — 15-char Indian GSTIN regex, valid State Code, and official **Mod-36 check digit** (`src/lib/audit/gstin.ts`).
4. **`TAX_MATH_MISMATCH` (`RED`)** — Taxable + CGST + SGST + IGST + Cess + Round-off vs printed total (`±₹1.00` tolerance).
5. **`TAX_TYPE_CONFLICT` (`RED`)** — Blocks CGST/SGST + IGST co-existence and validates `CGST == SGST` parity.
6. **`EINVOICE_QR_TAMPER_DETECTED` (`RED`)** — Decodes NIC/IRP E-Invoice QR JWT claims (`TotInvVal`, `SellerGstin`, `DocNo`, `Irn`) via `jsqr` / paste and optional **RSA-SHA256 public-key signature check** (`src/lib/audit/eInvoiceQrCrypto.ts`).
7. **`EINVOICE_BUYER_MISMATCH` (`RED`)** — Catches E-Invoice bills issued to a different `BuyerGstin`.
8. **`MSME_43BH_OVERDUE` (`RED`) & `MSME_43BH_DUE_SOON` (`YELLOW`)** — Validates `UDYAM-XX-00-0000000`, skips Medium enterprises per Income Tax Act Sec 43B(h), tracks 15/30/45-day payment deadlines, and alerts before tax disallowance (`src/lib/audit/msmeRcm.ts`).
9. **`RCM_TAX_CHARGED_BY_VENDOR` (`RED`) & `RCM_LIABILITY_DUE` (`YELLOW`)** — Detects notified GST Sec 9(3) Reverse Charge supplies (GTA, Advocate/Legal, Security, Sponsorship, Cab Hire, Director Sitting Fees).
10. **`ITC_MISSING_IN_GSTR2B` & `ITC_MISMATCH_GSTR2B` (`RED`)** — Matches uploaded GST Portal GSTR-2B JSON/CSV/XLSX returns (`src/lib/audit/gstr2b.ts`).
11. **`PAYMENT_MISMATCH` (`RED`)** — Reconciles invoices against Bank/Tally Excel/CSV sheets and auto-settles matched MSME traps (`src/lib/audit/reconcile.ts`).
12. **`STATE_TAX_CONFLICT` (`YELLOW`)** — Intra-state vs inter-state Place-of-Supply sanity check.
13. **`GST_RATE_DEVIATION` (`YELLOW`)** — Single-slab `taxableAmount × gstRate%` verification (`±₹2.00`).
14. **`DATE_ANOMALY` (`YELLOW`)** — Future dates & Sec 16(4) >18-month ITC time-bar detection.
15. **`MISSING_CRITICAL_FIELD` / `LOW_AI_CONFIDENCE` / `INVALID_UDYAM_NUMBER` / `INVALID_EINVOICE_QR` (`YELLOW`)** — Manual review guardrails.

---

## Key Engineering & Security Decisions

- **Serverless Storage Without Paid S3 (`src/lib/storage/storageProvider.ts`):** `HybridStorageProvider` writes to local disk in dev and automatically switches to **MongoDB GridFS** (`STORAGE_MODE=gridfs` or `VERCEL=1`) in production.
- **Spreadsheet Formula-Injection Defense (`src/lib/export/excel.ts`):** Escapes leading `=`, `+`, `-`, `@`, `\t`, `\r` cells across all 4 Excel sheets and `.csv` exports.
- **Defense-in-Depth Security:** `bcryptjs` password hashing, `jose` HttpOnly JWT sessions, sliding-window IP/user rate limiting (`src/lib/security/rateLimiter.ts`), `npm` CI verification (`.github/workflows/ci.yml`), and OWASP response headers (`X-Content-Type-Options`, `SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy` in `next.config.ts`).
- **Pro CA SaaS Workflow:**
  - **1-Click Live Demo Workspace (`POST /api/auth/demo`):** Instant seeded CA workspace with 2 clients, 6 bills (covering Math errors, Bad GSTIN Mod-36, Tampered E-Invoice QR, and MSME Sec 43B(h) + Advocate RCM), and real generated PDFs.
  - **Client Workspaces & Magic Upload Portals (`/clients`, `/portal/[token]`):** Scoped SHA-256 token links so clients upload multi-page PDFs (`pdf-lib` auto-splitter) with real-time **SSE** dashboard updates (`/api/audit-runs/[id]/stream`).
  - **Split-Screen Inspector v2 (`/invoices/[id]`):** Draggable divider, zoom/rotate, 1-click Smart Fix chips, E-Invoice QR scanner, MSME 45-day tracker, RCM toggles, and `J` / `K` navigation.
  - **LedgerGuard Memory AI Copilot (`Ctrl+/`):** Persists user chat history (`copilot_messages`) with scoped workspace telemetry (`src/lib/ai/copilotContext.ts`).
  - **One-Click Exports:** 4-sheet CA `.xlsx`, `.csv`, **Tally Prime Purchase XML (`?format=tally-xml`)**, WhatsApp/Email Vendor Dispute drafts, and Print Executive Report.

---

## ₹0 Free-Tier Local & Vercel Cloud Setup

### Prerequisites
- Node.js `>= 20`
- MongoDB (local Community Server or free **MongoDB Atlas M0** cluster)
- Google AI Studio **Gemini API Key**

### 1. Install Dependencies & Configure `.env.local`
```bash
npm install
```
Copy `.env.example` to `.env.local`:
- `MONGODB_URI`: Local URI or MongoDB Atlas M0 connection string
- `JWT_SECRET`: Random secret of **at least 32 characters**
- `GEMINI_API_KEY`: Your Google AI Studio API key (plus optional `GROQ_API_KEY` and `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` for multi-provider fallback)
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` *(optional)*: Enable **Continue with Google** (OAuth 2.0 + S256 PKCE + OIDC JWKS verification; Authorized Redirect URI: `<origin>/api/auth/google/callback`)
- `STORAGE_MODE`: `auto` (`local` in dev, `gridfs` automatically on Vercel)
- `NIC_EINVOICE_PUBLIC_KEY` *(optional)*: PEM public key to enforce RS256 cryptographic signature verification on NIC E-Invoice QR JWTs

### 2. Run Locally & Deploy on Vercel
```bash
npm run dev
```
Open `http://localhost:3000` and click **Try Live Demo Workspace** for instant seeded evaluation. For Vercel deployment, push to GitHub, connect the repo, add `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, and `STORAGE_MODE=gridfs` — zero external object storage required.

---

## Quality & Verification Commands
```bash
npm run typecheck   # Strict TypeScript (tsc --noEmit)
npm run lint        # ESLint
npm run test        # Vitest unit & route integration suites
npm run build       # Production Next.js build
```

---

## Compliance Disclaimer
LedgerGuard is an assistive pre-audit copilot designed to accelerate invoice verification and flag potential GST, ITC, MSME Sec 43B(h), and arithmetic anomalies. Final GST filing, Income Tax deductions, and statutory sign-off remain the responsibility of a qualified Chartered Accountant.
