"use client";

import { AlertTriangle, ArrowRight, CheckCircle2, OctagonAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { evaluateInvoiceAudit, type AuditEngineInput } from "@/lib/audit/rulesEngine";
import { formatIndianDate, formatINR } from "@/lib/format";

const BUYER_MH_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;
const VENDOR_MH_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const VENDOR_DL_GSTIN = `07AABCU9603R1Z${computeGstinCheckDigit("07AABCU9603R1Z")}`;
const CORRUPTED_GSTIN = `27AABCU9603R1Z${
  VENDOR_MH_GSTIN.charAt(14) === "A" ? "B" : "A"
}`;

interface SampleScenario {
  id: string;
  tabTitle: string;
  subtitle: string;
  input: AuditEngineInput;
}

const REFERENCE_DATE = new Date("2026-12-20T00:00:00.000Z");

const SCENARIOS: SampleScenario[] = [
  {
    id: "clean",
    tabTitle: "1. Compliant GST Bill",
    subtitle: "Intra-state 18% GST",
    input: {
      fileHash: "1".repeat(64),
      extractedData: {
        vendorName: "Apex Industrial Supplies Pvt Ltd",
        vendorGstin: VENDOR_MH_GSTIN,
        invoiceNumber: "APX/26-27/0419",
        invoiceDate: "2026-12-12",
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 11800,
        gstRate: 18,
      },
      aiMeta: { confidenceScore: 97, fallbackTriggered: false },
      context: { businessGstin: BUYER_MH_GSTIN, referenceDate: REFERENCE_DATE },
    },
  },
  {
    id: "math-error",
    tabTitle: "2. ₹600 Math + Tax Conflict",
    subtitle: "Total & state mismatch",
    input: {
      fileHash: "2".repeat(64),
      extractedData: {
        vendorName: "Bharat Freight Carriers",
        vendorGstin: VENDOR_DL_GSTIN,
        invoiceNumber: "BFC/DEL/882",
        invoiceDate: "2026-12-14",
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 11200,
        gstRate: 18,
      },
      aiMeta: { confidenceScore: 92, fallbackTriggered: false },
      context: { businessGstin: BUYER_MH_GSTIN, referenceDate: REFERENCE_DATE },
    },
  },
  {
    id: "gstin-typo",
    tabTitle: "3. Fake GSTIN + Bank Variance",
    subtitle: "Mod-36 & sheet mismatch",
    input: {
      fileHash: "3".repeat(64),
      extractedData: {
        vendorName: "Metro Stationery Mart",
        vendorGstin: CORRUPTED_GSTIN,
        invoiceNumber: "MSM-1094",
        invoiceDate: null,
        placeOfSupplyStateCode: null,
        taxableAmount: 5000,
        cgst: 450,
        sgst: 450,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 5900,
        gstRate: 18,
      },
      aiMeta: { confidenceScore: 68, fallbackTriggered: false },
      context: {
        businessGstin: BUYER_MH_GSTIN,
        referenceDate: REFERENCE_DATE,
        reconciliation: {
          status: "AMOUNT_MISMATCH",
          sheetAmount: 5400,
          sheetReference: "NEFT-90412",
        },
      },
    },
  },
];

export function LiveAuditSandbox() {
  const [selectedId, setSelectedId] = useState<string>(SCENARIOS[1]!.id);

  const activeScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0]!,
    [selectedId]
  );

  const auditResult = useMemo(
    () => evaluateInvoiceAudit(activeScenario.input),
    [activeScenario]
  );

  const data = activeScenario.input.extractedData;

  return (
    <div className="lg-card overflow-hidden rounded-2xl">
      {/* Scenario Selector Tabs */}
      <div
        role="tablist"
        aria-label="Select a sample Indian GST invoice to audit live"
        className="grid divide-y divide-slate-200/80 border-b border-slate-200/80 bg-slate-50/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-white/[0.02]"
      >
        {SCENARIOS.map((scenario) => {
          const selected = scenario.id === activeScenario.id;
          return (
            <button
              key={scenario.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedId(scenario.id)}
              className={`relative px-5 py-4 text-left transition-all ${
                selected
                  ? "bg-white text-slate-950 shadow-2xs dark:bg-white/[0.06] dark:text-white"
                  : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.03] dark:hover:text-slate-200"
              }`}
            >
              {selected ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-indigo-500 to-emerald-500"
                />
              ) : null}
              <span className="block text-xs font-semibold sm:text-sm">
                {scenario.tabTitle}
              </span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                {scenario.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Split-Screen Audit Output */}
      <div className="grid divide-y divide-slate-200/80 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-white/[0.07]">
        {/* Left: Simulated Extracted Bill */}
        <div className="bg-slate-50/60 p-6 lg:col-span-5 dark:bg-[#080C16]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Extracted Bill Payload
            </span>
            <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              Buyer State: 27 (MH)
            </span>
          </div>

          <div className="lg-card mt-4 rounded-xl p-5">
            <p className="text-sm font-semibold text-slate-950 dark:text-white">
              {data.vendorName ?? "Unknown Vendor"}
            </p>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Vendor GSTIN</dt>
                <dd className="font-mono font-medium text-slate-800 dark:text-slate-200">
                  {data.vendorGstin ?? "Missing"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Invoice #</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {data.invoiceNumber ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Invoice Date</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {formatIndianDate(data.invoiceDate)}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-1.5 border-t border-dashed border-slate-200 pt-3 font-mono text-xs tabular-nums text-slate-700 dark:border-white/10 dark:text-slate-300">
              <div className="flex justify-between">
                <span>Taxable Value</span>
                <span>{formatINR(data.taxableAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span>CGST</span>
                <span>{formatINR(data.cgst)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST</span>
                <span>{formatINR(data.sgst)}</span>
              </div>
              <div className="flex justify-between">
                <span>IGST</span>
                <span>{formatINR(data.igst)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-slate-950 dark:border-white/10 dark:text-white">
                <span>Printed Total</span>
                <span>{formatINR(data.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Deterministic Engine Verdict */}
        <div className="flex flex-col justify-between p-6 lg:col-span-7 dark:bg-[#0B101B]">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  rulesEngine.ts Live Output
                </span>
                <StatusBadge status={auditResult.auditStatus} />
              </div>

              <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                Discrepancy: {formatINR(auditResult.discrepancyAmount)}
              </span>
            </div>

            {auditResult.flags.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <p className="font-semibold">All 11 deterministic GST checks passed</p>
                  <p className="mt-1 text-xs leading-5 text-emerald-900 dark:text-emerald-300">
                    Mod-36 GSTIN checksum verified, intra-state CGST = SGST parity confirmed,
                    and total matches within ±₹1.00 tolerance. Ready for Tally export.
                  </p>
                </div>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {auditResult.flags.map((flag, idx) => {
                  const isError = flag.severity === "ERROR";
                  return (
                    <li
                      key={`${flag.code}-${idx}`}
                      className={`rounded-xl border p-3.5 text-xs transition-colors ${
                        isError
                          ? "border-rose-200 bg-rose-50/85 text-rose-950 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-200"
                          : "border-amber-200 bg-amber-50/85 text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/12 dark:text-amber-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
                          {isError ? (
                            <OctagonAlert className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                          )}
                          <span>{flag.code}</span>
                        </span>

                        {flag.discrepancyAmount !== undefined ? (
                          <span className="rounded bg-white/80 px-2 py-0.5 font-mono font-semibold tabular-nums dark:bg-black/30">
                            Variance: {formatINR(flag.discrepancyAmount)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 leading-5">{flag.message}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-4 text-xs text-slate-600 dark:border-white/[0.07] dark:text-slate-400">
            <span>Executed live in-browser via pure TypeScript rulesEngine.</span>
            <Link
              href="/register"
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 transition-colors hover:text-indigo-500 hover:underline dark:text-indigo-400"
            >
              <span>Audit your own bills</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
