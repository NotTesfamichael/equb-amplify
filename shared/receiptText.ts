import type { PayMethod, ReceiptRead } from './model';

/**
 * Turns Amazon Textract's AnalyzeExpense output for an Ethiopian payment
 * receipt into a ReceiptRead. Used when the Bedrock model is not available.
 * Only what is printed is returned; anything unclear is left null.
 */
export interface ExpenseField {
  type?: string; // Textract field type: INVOICE_RECEIPT_ID, INVOICE_RECEIPT_DATE, TOTAL, AMOUNT_PAID, OTHER, ...
  label?: string; // the printed label, e.g. "Transaction Number:"
  value?: string;
  confidence?: number; // 0 to 100
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A printed date as YYYY-MM-DD (Gregorian), or null. */
export function parseReceiptDate(text: string): string | null {
  const ok = (y: number, m: number, d: number) =>
    y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
  let m = text.match(/(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
  if (m) return ok(+m[1]!, +m[2]!, +m[3]!);
  m = text.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); // day first, as Ethiopian banks print it
  if (m) return ok(+m[3]!, +m[2]!, +m[1]!);
  m = text.match(/(\d{1,2})[\s-]+([A-Za-z]{3})[a-z]*[\s,-]+(\d{4})/);
  if (m) return ok(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!);
  m = text.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) return ok(+m[3]!, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, +m[2]!);
  return null;
}

/** A birr amount printed with ETB/Birr/Br, e.g. "-500.00 (ETB)" or "ETB 1,250", or null. */
export function parseBirr(text: string): number | null {
  const m =
    text.match(/(-?\s*[\d,]+(?:\.\d{1,2})?)\s*\(?\s*(?:ETB|birr|br\b)/i) ?? text.match(/(?:ETB|birr|br)\.?\s*(-?\s*[\d,]+(?:\.\d{1,2})?)/i);
  if (!m) return null;
  const n = Math.abs(Number(m[1]!.replace(/[\s,]/g, '')));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const FEE = /fee|charge|vat|tax|commission|balance/i;

export function readFromExpense(fields: ExpenseField[], lines: string[]): ReceiptRead {
  const all = lines.join('\n');
  const byLabel = (re: RegExp) => fields.find((f) => f.label && re.test(f.label) && f.value)?.value?.trim() ?? null;

  const reference =
    fields.find((f) => f.type === 'INVOICE_RECEIPT_ID' && f.value)?.value?.trim() ??
    byLabel(/transaction\s*(no|number|id|ref)|reference|ref\.?\s*no|receipt\s*(no|number)|txn/i);

  const dates = fields
    .filter((f) => f.type === 'INVOICE_RECEIPT_DATE' && f.value)
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
    .map((f) => parseReceiptDate(f.value!));
  const paidOn = dates.find(Boolean) ?? parseReceiptDate(byLabel(/date|time/i) ?? '') ?? null;

  // The amount: a total Textract recognised, else the largest birr figure not printed as a fee.
  let amount: number | null = null;
  const total = fields.find((f) => (f.type === 'TOTAL' || f.type === 'AMOUNT_PAID') && f.value);
  if (total) amount = parseBirr(total.value!) ?? (Number(total.value!.replace(/[^\d.]/g, '')) || null);
  if (!amount) {
    const candidates = lines
      .map((line, i) => ({ n: parseBirr(line), fee: FEE.test(line) || FEE.test(lines[i - 1] ?? '') }))
      .filter((c) => c.n && !c.fee)
      .map((c) => c.n!);
    amount = candidates.length ? Math.max(...candidates) : null;
  }

  const payee = byLabel(/^(transaction\s*)?to\b|receiver|beneficiary|credited|paid\s*to|recipient/i);
  const payer = byLabel(/^(transaction\s*)?from\b|sender|payer|debited|paid\s*by/i);

  let method: PayMethod | null = null;
  if (/tele\s*birr/i.test(all)) method = 'telebirr';
  else if (/\bcbe\b|commercial bank of ethiopia/i.test(all)) method = 'cbe';
  else if (/bank/i.test(all)) method = 'other';

  const found = [amount, reference, paidOn].filter(Boolean).length;
  const failed = /fail|unsuccessful|declined|reversed/i.test(all);
  return {
    amount: amount ? Math.round(amount * 100) / 100 : null,
    reference: reference?.slice(0, 64) ?? null,
    paidOn,
    payer: payer?.slice(0, 80) ?? null,
    payee: payee?.slice(0, 80) ?? null,
    method,
    confidence: failed ? 'low' : found === 3 ? 'high' : found === 2 ? 'medium' : 'low',
    notes: failed ? 'The receipt says the transfer did not go through.' : found === 0 ? 'This does not look like a payment receipt.' : null,
  };
}
