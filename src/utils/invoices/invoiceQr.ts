/** A QR code printed at the foot of every sale invoice: payment details, a social page, a review link. */
export interface InvoiceQr {
  /** Caption printed under the code, e.g. "Pay by JazzCash" */
  label: string;
  /** What the code holds: a link, an account number, any text */
  data: string;
  /** Off keeps the code saved but leaves it off the invoice */
  enabled: boolean;
}

export const MAX_INVOICE_QRS = 3;
export const MAX_QR_LABEL = 40;
// A thermal QR stays scannable at 80 mm up to a few hundred characters.
export const MAX_QR_DATA = 300;

/** The saved list, cleaned: codes without content are dropped, sizes capped. */
export function parseInvoiceQrs(raw: unknown): InvoiceQr[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
    .map(q => ({
      label: String(q.label ?? '').trim().slice(0, MAX_QR_LABEL),
      data: String(q.data ?? '').trim().slice(0, MAX_QR_DATA),
      enabled: q.enabled !== false, // codes saved before the switch existed stay on
    }))
    .filter(q => q.data)
    .slice(0, MAX_INVOICE_QRS);
}
