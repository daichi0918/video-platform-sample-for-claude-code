/**
 * Formatting helpers shared by the public catalog and detail pages.
 */

/**
 * Formats an integer JPY amount for display.
 *
 * - `0` (or a negative/invalid value) renders as "無料".
 * - Positive amounts use the yen sign with grouped digits, e.g. 3000 -> "¥3,000".
 */
export function formatPriceJPY(price: number): string {
  if (!Number.isFinite(price) || price <= 0) {
    return "無料";
  }
  return `¥${Math.round(price).toLocaleString("ja-JP")}`;
}

/**
 * Trims `text` to at most `max` characters, appending an ellipsis when it had to
 * be shortened. Whitespace is collapsed so multi-line descriptions read as a
 * single-line excerpt on cards.
 */
export function excerpt(text: string, max = 120): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) {
    return normalized;
  }
  return `${normalized.slice(0, max).trimEnd()}…`;
}
