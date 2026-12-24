const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/**
 * Formats a numeric value in Indian Rupee notation (e.g., ₹1,24,500.00).
 */
export function formatINR(
  amount: number | null | undefined,
  options?: { showSymbol?: boolean; decimals?: number }
): string {
  const safeAmount = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  const decimals = options?.decimals ?? 2;
  const showSymbol = options?.showSymbol ?? true;

  const isNegative = safeAmount < 0;
  const absFormatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safeAmount));

  const prefix = showSymbol ? "₹" : "";
  return isNegative ? `-${prefix}${absFormatted}` : `${prefix}${absFormatted}`;
}

/**
 * Rounds currency to 2 decimal places safely to avoid IEEE-754 float drift.
 */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function buildValidatedUtcDate(year: number, monthIndex: number, day: number): Date | null {
  if (year < 1990 || year > 2100) return null;
  if (monthIndex < 0 || monthIndex > 11) return null;
  if (day < 1 || day > 31) return null;

  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function expandTwoDigitYear(twoDigitYear: number): number {
  return twoDigitYear >= 70 ? 1900 + twoDigitYear : 2000 + twoDigitYear;
}

/**
 * Parses Indian invoice date formats into a UTC midnight Date without US MM/DD confusion.
 * Supports: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY, DD-MMM-YYYY, DD MMM YYYY.
 */
export function parseIndianDate(input: string | Date | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }

  const trimmed = input.trim();
  if (!trimmed) return null;

  // ISO format: YYYY-MM-DD or full ISO timestamp
  const isoDateOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]) - 1;
    const day = Number(isoDateOnly[3]);
    return buildValidatedUtcDate(year, month, day);
  }

  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  // Indian numeric format: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, DD/MM/YY
  const dmyNumeric = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/.exec(trimmed);
  if (dmyNumeric) {
    const day = Number(dmyNumeric[1]);
    const month = Number(dmyNumeric[2]) - 1;
    const rawYear = Number(dmyNumeric[3]);
    const year = dmyNumeric[3]!.length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    return buildValidatedUtcDate(year, month, day);
  }

  // Named month format: DD-MMM-YYYY or DD MMM YYYY or DD-MMM-YY
  const dmyNamed = /^(\d{1,2})[\s\-/]([A-Za-z]{3,9})[\s\-/,]+(\d{2}|\d{4})$/.exec(trimmed);
  if (dmyNamed) {
    const day = Number(dmyNamed[1]);
    const monthKey = dmyNamed[2]!.toLowerCase();
    const monthIndex = MONTHS[monthKey];
    if (monthIndex === undefined) return null;
    const rawYear = Number(dmyNamed[3]);
    const year = dmyNamed[3]!.length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
    return buildValidatedUtcDate(year, monthIndex, day);
  }

  return null;
}

/**
 * Formats a Date into Indian readable style: "20 Dec 2026".
 */
export function formatIndianDate(input: Date | string | null | undefined): string {
  const date = parseIndianDate(input);
  if (!date) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Formats an ISO timestamp or Date into readable IST date-time (e.g., "21 Dec 2026, 05:18 pm IST").
 */
export function formatDateTimeIST(input: Date | string | null | undefined): string {
  const date = parseIndianDate(input);
  if (!date) return "—";

  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);

  return `${formatted} IST`;
}
