"use client";

import { CheckCircle2, OctagonAlert, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { computeGstinCheckDigit, validateGstin } from "@/lib/audit/gstin";

const SAMPLE_VALID_MH = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const SAMPLE_VALID_DL = `07AAACB2894G1Z${computeGstinCheckDigit("07AAACB2894G1Z")}`;
const SAMPLE_BAD_CHECKSUM = `27AABCU9603R1Z${
  SAMPLE_VALID_MH.charAt(14) === "A" ? "B" : "A"
}`;

export function GstinToolClient() {
  const [gstin, setGstin] = useState(SAMPLE_VALID_MH);

  const result = useMemo(() => validateGstin(gstin), [gstin]);

  return (
    <SpotlightCard id-tag="gstin-tool" className="rounded-2xl p-6 sm:p-8" interactive={false}>
      <div id="gstin-tool" className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Free Public Compliance Utility
          </span>
          <h2 className="mt-1 text-xl font-semibold text-slate-950 dark:text-white">
            Indian GSTIN Format &amp; Mod-36 Checksum Validator
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setGstin(SAMPLE_VALID_MH)}
            className="lg-btn-secondary rounded-lg px-3 py-1.5 font-mono text-xs font-medium"
          >
            Valid MH (27)
          </button>
          <button
            type="button"
            onClick={() => setGstin(SAMPLE_VALID_DL)}
            className="lg-btn-secondary rounded-lg px-3 py-1.5 font-mono text-xs font-medium"
          >
            Valid DL (07)
          </button>
          <button
            type="button"
            onClick={() => setGstin(SAMPLE_BAD_CHECKSUM)}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-mono text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 active:scale-[0.98] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            Typo Checksum
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <label
            htmlFor="public-gstin-input"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Enter 15-character GSTIN
          </label>
          <input
            id="public-gstin-input"
            type="text"
            maxLength={15}
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            placeholder="27AABCU9603R1Z5"
            className="mt-1.5 block min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 font-mono text-base font-semibold tracking-wider text-slate-950 uppercase transition-colors focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-[#080C16] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
          />
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Structure: <code className="font-mono">2 State + 10 PAN + 1 Entity + Z + 1 Checksum</code>
          </p>
        </div>

        <div className="lg:col-span-6">
          {result.isValid ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-500/12 dark:text-emerald-200">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>Valid Indian GSTIN</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-emerald-800 dark:text-emerald-300">State / UT</dt>
                  <dd className="mt-0.5 font-semibold">
                    {result.stateName} ({result.stateCode})
                  </dd>
                </div>
                <div>
                  <dt className="text-emerald-800 dark:text-emerald-300">PAN Embedded</dt>
                  <dd className="mt-0.5 font-mono font-semibold">
                    {result.normalized?.slice(2, 12)}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-4 text-sm text-rose-950 dark:border-rose-500/25 dark:bg-rose-500/12 dark:text-rose-200">
              <div className="flex items-center gap-2 font-semibold">
                <OctagonAlert className="h-4.5 w-4.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                <span>Invalid GSTIN ({result.reason})</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-rose-900 dark:text-rose-200">
                {result.reason === "INVALID_CHECKSUM"
                  ? `15th Mod-36 check digit failed. Expected '${result.expectedCheckDigit}', found '${result.normalized?.charAt(14)}'.`
                  : result.reason === "INVALID_STATE_CODE"
                    ? `State code '${result.stateCode}' is not a valid Indian GST jurisdiction.`
                    : "Must match the 15-character Indian GSTIN structure."}
              </p>
            </div>
          )}
        </div>
      </div>
    </SpotlightCard>
  );
}
