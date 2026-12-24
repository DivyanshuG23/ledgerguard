const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const GSTIN_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const GST_STATE_CODES: Readonly<Record<string, string>> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman & Diu (Legacy)",
  "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (Pre-bifurcation)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

export type GstinValidationReason =
  | "EMPTY"
  | "INVALID_FORMAT"
  | "INVALID_STATE_CODE"
  | "INVALID_CHECKSUM";

export interface GstinValidationResult {
  isValid: boolean;
  normalized: string | null;
  stateCode: string | null;
  stateName: string | null;
  reason?: GstinValidationReason;
  expectedCheckDigit?: string;
}

/**
 * Computes the official GSTN Mod-36 15th-character check digit from the first 14 characters.
 */
export function computeGstinCheckDigit(gstinPrefix14: string): string {
  const upper = gstinPrefix14.trim().toUpperCase();
  if (upper.length !== 14) {
    throw new Error("GSTIN prefix must be exactly 14 characters");
  }

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = upper.charAt(i);
    const codePoint = GSTIN_CHARSET.indexOf(ch);
    if (codePoint === -1) {
      throw new Error(`Invalid character '${ch}' in GSTIN prefix`);
    }

    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }

  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARSET.charAt(checkCodePoint);
}

/**
 * Validates an Indian GSTIN using regex structure, valid state code, and Mod-36 checksum.
 */
export function validateGstin(rawGstin: string | null | undefined): GstinValidationResult {
  if (!rawGstin) {
    return {
      isValid: false,
      normalized: null,
      stateCode: null,
      stateName: null,
      reason: "EMPTY",
    };
  }

  const normalized = rawGstin.trim().toUpperCase();
  if (!normalized) {
    return {
      isValid: false,
      normalized: null,
      stateCode: null,
      stateName: null,
      reason: "EMPTY",
    };
  }

  if (!GSTIN_REGEX.test(normalized)) {
    return {
      isValid: false,
      normalized,
      stateCode: null,
      stateName: null,
      reason: "INVALID_FORMAT",
    };
  }

  const stateCode = normalized.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] ?? null;
  if (!stateName) {
    return {
      isValid: false,
      normalized,
      stateCode,
      stateName: null,
      reason: "INVALID_STATE_CODE",
    };
  }

  const expectedCheckDigit = computeGstinCheckDigit(normalized.slice(0, 14));
  const actualCheckDigit = normalized.charAt(14);
  if (actualCheckDigit !== expectedCheckDigit) {
    return {
      isValid: false,
      normalized,
      stateCode,
      stateName,
      reason: "INVALID_CHECKSUM",
      expectedCheckDigit,
    };
  }

  return {
    isValid: true,
    normalized,
    stateCode,
    stateName,
  };
}
