/**
 * Utility functions for Indian currency, quantity, and rate formatting matching Tally specifications.
 */

export const formatIndianCurrency = (value: number | undefined | null): string => {
  const num = typeof value === "number" && !isNaN(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
};

export const formatQuantity = (
  quantity: number | undefined | null,
  uomSymbol?: string,
  decimals: number = 3
): string => {
  const num = typeof quantity === "number" && !isNaN(quantity) ? quantity : 0;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
  return uomSymbol && uomSymbol.trim().length > 0 ? `${formatted} ${uomSymbol.trim()}` : formatted;
};

export const formatRate = (rate: number | undefined | null, decimals: number = 2): string => {
  const num = typeof rate === "number" && !isNaN(rate) ? rate : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
};

/**
 * Rounds a quantity number to maximum 3 decimal places (preventing floating-point precision issues).
 */
export const roundQuantity = (value: number | undefined | null, decimals: number = 3): number => {
  if (value === undefined || value === null || isNaN(Number(value))) return 0;
  return Number(Number(value).toFixed(decimals));
};

/**
 * Rounds a monetary amount to maximum 2 decimal places.
 */
export const roundAmount = (value: number | undefined | null, decimals: number = 2): number => {
  if (value === undefined || value === null || isNaN(Number(value))) return 0;
  return Number(Number(value).toFixed(decimals));
};

/**
 * Rounds a rate to maximum 2 decimal places.
 */
export const roundRate = (value: number | undefined | null, decimals: number = 2): number => {
  return roundAmount(value, decimals);
};

/**
 * Validates that a numeric value's fractional part does not exceed `maxDecimals` decimal places.
 */
export const validateDecimalPlaces = (val: number | undefined | null, maxDecimals: number = 3): boolean => {
  if (val === undefined || val === null || isNaN(Number(val))) return true;
  const str = Number(val).toString();
  if (str.includes("e-") || str.includes("E-")) {
    return false;
  }
  const parts = str.split(".");
  return parts.length < 2 || parts[1].length <= maxDecimals;
};

export const formatDate = (date: Date | string | undefined | null): string => {
  if (!date) return "-";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "-";
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

/**
 * Parses calendar voucher date consistently to UTC noon to prevent timezone shifts (e.g. 20th becoming 19th).
 * Supports YYYY-MM-DD (including ISO timestamps) and DD-MM-YYYY / DD/MM/YYYY formats.
 */
export const parseVoucherDate = (dateInput: string | Date | undefined): Date => {
  if (!dateInput) {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0));
  }
  if (dateInput instanceof Date) return dateInput;

  const str = String(dateInput).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    // Setting to UTC noon (12:00:00Z) guarantees no timezone offset (±12h) will cross calendar day boundaries
    return new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
  }

  const dmyMatch = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    const candidate = new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
    if (
      candidate.getUTCFullYear() === year &&
      candidate.getUTCMonth() === month &&
      candidate.getUTCDate() === day
    ) {
      return candidate;
    }
  }

  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0));
  }
  return parsed;
};

export interface FinancialYearRange {
  label: string;
  start: Date;
  end: Date;
}

/**
 * Returns the Indian financial year cycle (April 1 to March 31 of next year)
 * for a given date.
 */
export const getFinancialYearRange = (dateInput: Date | string): FinancialYearRange => {
  const date = dateInput instanceof Date ? dateInput : parseVoucherDate(dateInput);
  const validDate = isNaN(date.getTime()) ? new Date() : date;
  const year = validDate.getUTCFullYear();
  const month = validDate.getUTCMonth(); // 0 = Jan, 2 = Mar, 3 = Apr
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;

  return {
    label: `${startYear}-${endYear}`,
    start: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(endYear, 2, 31, 23, 59, 59, 999)),
  };
};

/**
 * Returns the financial year label (e.g. "2026-2027") for April 1 - March 31 cycle.
 */
export const getFinancialYearLabel = (dateInput: Date | string): string => {
  return getFinancialYearRange(dateInput).label;
};
