import { describe, it, expect } from 'vitest';
import { parseInvoiceQrs, MAX_INVOICE_QRS, MAX_QR_DATA } from '../invoices/invoiceQr';

describe('parseInvoiceQrs', () => {
  it('keeps codes with content, trimmed and capped', () => {
    const r = parseInvoiceQrs([
      { label: ' Pay ', data: ' jazzcash ' },
      { label: 'Empty', data: '  ' },
      { label: 'Long', data: 'x'.repeat(500) },
      { label: 'A', data: 'a' }, { label: 'B', data: 'b' },
    ]);
    expect(r).toHaveLength(MAX_INVOICE_QRS);
    expect(r[0]).toEqual({ label: 'Pay', data: 'jazzcash', enabled: true });
    expect(r[1].data).toHaveLength(MAX_QR_DATA);
  });

  it('keeps disabled codes, marked off', () => {
    expect(parseInvoiceQrs([{ label: 'Off', data: 'x', enabled: false }])).toEqual([{ label: 'Off', data: 'x', enabled: false }]);
  });

  it('ignores anything that is not a list', () => {
    expect(parseInvoiceQrs(undefined)).toEqual([]);
    expect(parseInvoiceQrs('[{"data":"x"}]')).toEqual([]);
  });
});
