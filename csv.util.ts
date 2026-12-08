/**
 * Sanitises a value for safe CSV export (RFC 4180 + OWASP CSV / Formula Injection protection).
 *
 * - Preserves legitimate finite numeric values and pure numeric strings (e.g., "42", "-12.5").
 * - Strips non-printable ASCII control characters (excluding \t, \r, \n).
 * - Neutralises spreadsheet formula prefixes (=, +, -, @, \t, \r), including after leading whitespace.
 * - Quotes fields containing commas, double quotes, newlines, or neutralisation quotes.
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  const raw = String(value);

  // Preserve legitimate pure numeric strings (no formula operators or letters)
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    return raw;
  }

  // Remove dangerous ASCII control characters other than \t, \r, \n
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  const trimmedLeading = cleaned.replace(/^[\s\t\r\n]+/, '');
  const hasDangerousPrefix =
    /^[=+\-@\t\r]/.test(cleaned) || /^[=+\-@]/.test(trimmedLeading);

  const neutralised = hasDangerousPrefix ? `'${cleaned}` : cleaned;

  if (
    neutralised.includes(',') ||
    neutralised.includes('"') ||
    neutralised.includes('\n') ||
    neutralised.includes('\r') ||
    neutralised.startsWith("'")
  ) {
    return `"${neutralised.replace(/"/g, '""')}"`;
  }

  return neutralised;
}
