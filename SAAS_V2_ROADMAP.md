# LedgerGuard SaaS v2 — Master Codebase Audit & Upgrade Roadmap

> **Goal:** Elevate LedgerGuard from a strong v1 portfolio MVP to a **Real-World Commercial FinTech SaaS** (beyond placement level) with CA-grade workflows, cloud-ready ₹0 architecture, and Stripe/Linear-caliber interactive UI.

---

## 1. Honest Codebase Audit (v1 Current State vs SaaS Bar)

### What Is Already Production-Grade (v1 Strengths)
- **Hybrid AI + Deterministic Rules (`src/lib/audit/rulesEngine.ts`, `gstin.ts`):** 11 pure TypeScript rules + Mod-36 GSTIN checksum + 72 passing Vitest unit & integration tests.
- **Security & Validation:** Magic-byte file validation, path-traversal protection, `bcryptjs` + HTTP-only HS256 JWT cookies, 403 tenant isolation, and CSV formula-injection neutralization.
- **Connected Website + Cockpit:** Public multi-page site (`/`, `/features`, `/rules`, `/pricing`) + CA Cockpit (`/dashboard`, `/upload`, `/vendors`, `/analytics`, `/settings`, `/audit/[id]`, `/invoices/[id]`, `Ctrl+K` Command Palette).

### 7 Critical Gaps Blocking Commercial SaaS Readiness
1. **Single-Business Limitation:** `User` only supports one `businessGstin`. Real Indian CA firms manage **20–100 clients** and need isolated client workspaces + an instant Client Switcher.
2. **Missing GSTR-2B Portal Reconciliation:** Bank sheet matching exists, but the #1 ITC pain in India is matching vendor bills against Government **GSTR-2B JSON/CSV/Excel** to catch suppliers who didn't file returns.
3. **No Direct Tally Prime XML Export:** CAs love Excel, but importing Purchase Vouchers directly into Tally Prime via **Tally XML (`<ENVELOPE>`)** turns a nice tool into a daily workflow habit.
4. **Local Disk Storage Breaks on Vercel:** `LocalDiskStorage` loses uploaded files on ephemeral serverless hosts. Adding **MongoDB GridFS** keeps cloud hosting at **₹0** inside MongoDB Atlas M0.
5. **No 1-Click Live Demo Workspace:** Visitors/recruiters/CA pilots must currently create an account and upload their own PDFs before seeing the live dashboard, analytics, or inspector.
6. **No Immutable Compliance Activity Log:** FinTech SaaS products log every audit run, override, reconciliation, and export event for team accountability.
7. **Frontend Polish Gap (Good → Exceptional):** Missing Light/Dark Ledger Theme toggle, global Toast stack, top Client Switcher bar, interactive hover tooltips on charts, slide-over Quick Inspect drawer, draggable split-screen divider, `J`/`K` keyboard triage, and 1-click smart-fix suggestions.

---

## 2. SaaS v2 — 5-Phase Execution Plan

### v2 Phase 1: Cloud Storage (`GridFS`) & Multi-Client CA Data Layer
- Add `Client` Mongoose model (`userId`, `name`, `gstin`, `stateCode`, `contactPerson`, `email`, `notes`) + optional `clientId` on `AuditRun` & `Invoice` (backward-compatible).
- Add `AuditLog` Mongoose model (`userId`, `clientId`, `entityType`, `entityId`, `action`, `summary`, `metadata`).
- Implement `GridFsStorageProvider` in `src/lib/storage/storageProvider.ts` (`STORAGE_MODE=local|gridfs`, auto-selecting GridFS when configured or on Vercel).
- Build `/api/clients` (`GET`, `POST`, `PATCH`, `DELETE`) + `clientId` filtering on `/api/audit-runs`, `/vendors`, `/analytics`, `/dashboard`.
- **Quality Gate:** Unit & route tests for `Client` GSTIN validation, GridFS storage abstraction, and multi-client isolation.

### v2 Phase 2: GSTR-2B ITC Reconciliation & Tally Prime XML Export
- Implement `src/lib/audit/gstr2b.ts`: parses Govt GSTN GSTR-2B JSON (`data.docdata.b2b`) and CSV/XLSX GSTR-2B sheets, matches invoices deterministically (`MATCHED_2B`, `MISSING_IN_2B`, `TAX_MISMATCH_2B`, `GSTIN_MISMATCH_2B`), and feeds `ITC_MISSING_IN_GSTR2B` / `ITC_MISMATCH_GSTR2B` into `rulesEngine.ts`.
- Build `POST /api/audit-runs/[id]/reconcile-2b`.
- Implement `src/lib/export/tallyXml.ts`: generates valid Tally Prime Purchase Voucher XML (`<ENVELOPE>`) for verified `GREEN` invoices (`GET /api/audit-runs/[id]/export?format=tally-xml`).
- **Quality Gate:** Unit tests for GSTN JSON parsing, GSTR-2B mismatch flagging, and XML escaping/structure.

### v2 Phase 3: 1-Click Demo CA Workspace & Activity Feed
- Implement `src/lib/demo/seedDemoWorkspace.ts` + `POST /api/auth/demo`: creates a realistic seeded CA firm with 2 clients (*Apex Retail Pvt Ltd*, *Kiran Pharma Distributors*), synthetic sample PDF bills stored cleanly, and pre-audited `GREEN` / `YELLOW` / `RED` bills.
- Implement `GET /api/activity` returning recent compliance events.
- **Quality Gate:** Unit tests verifying demo seed integrity and zero cross-tenant leakage.

### v2 Phase 4: Next-Gen SaaS Design System & Core UI Engine
- **Theme Engine:** Crisp Light Ledger + Obsidian Dark Mode (`html.dark`) toggle with zero-FOUC initialization.
- **Global Toast Stack (`ToastProvider`):** Bottom-right animated toasts for copy, save, export, and audit actions.
- **Upgraded `AppShell`:** Top SaaS Command Bar with active **Client Switcher**, `Ctrl+K` Command Palette (including clients & actions), Theme toggle, and Activity Feed link.
- **Interactive SVG Charts:** Smooth hover tooltips & crosshairs on Dashboard & `/analytics`.
- **Quality Gate:** `tsc`, `eslint`, `vitest`, `next build` all zero warnings/errors.

### v2 Phase 5: Pro CA Ergonomics & Website Upgrade
- **Pro Split-Screen Inspector v2 (`/invoices/[id]`):** Draggable split divider, **1-Click Smart Fix Chips** beside flagged fields (`Apply ₹11,800.00` / `Fix Check Digit`), and `J`/`K` keyboard shortcuts.
- **Audit Report v2 (`/audit/[id]`):** **Slide-Over Quick Inspector Drawer**, GSTR-2B Reconciliation modal, and **Export Tally XML** button.
- **New SaaS Pages:** `/clients` (Multi-Client Directory) and `/activity` (Compliance Audit Timeline).
- **Website Home Upgrade (`/`):** Add **1-Click "Launch Live Demo Workspace"** directly in the Hero & CTA banner so anyone can test the full SaaS in 1 click!
- **Quality Gate:** Full end-to-end verification + updated `README.md` with ₹0 Vercel + Atlas + GridFS deployment guide.
