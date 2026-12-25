import { useState, useEffect } from 'react';
import { Loader2, FileText, CheckCircle2, AlertCircle, Check, Ticket, QrCode, Plus, Trash2 } from 'lucide-react';
import { MAX_INVOICE_QRS, MAX_QR_DATA, MAX_QR_LABEL } from '../../utils/invoices/invoiceQr';
import { useAuth } from '../../contexts/AuthContext';
import { useGlobalSettings, type CompanySettings } from '../../contexts/SettingsContext';
import { SettingsHeader } from './SettingsHeader';
import { AdminOnly } from './AdminOnly';
import { pageCls, inputCls, textareaCls, labelCls } from './formStyles';

type PrintForm = Pick<CompanySettings, 'invoiceLanguage' | 'invoiceNote' | 'invoiceNoteUrdu' | 'luckyDrawCopies' | 'luckyDrawCut' | 'invoiceQrCodes'>;

const pick = (c: CompanySettings): PrintForm => ({
  invoiceLanguage: c.invoiceLanguage,
  invoiceNote: c.invoiceNote,
  invoiceNoteUrdu: c.invoiceNoteUrdu,
  luckyDrawCopies: c.luckyDrawCopies,
  luckyDrawCut: c.luckyDrawCut,
  invoiceQrCodes: c.invoiceQrCodes,
});

const LANGUAGES: { value: PrintForm['invoiceLanguage']; label: string; hint: string }[] = [
  { value: 'en', label: 'English', hint: 'English labels and product names, English invoice note.' },
  { value: 'ur', label: 'اردو (Urdu)', hint: 'Urdu labels, right-to-left layout, Urdu product names (English name when none is set), Urdu invoice note.' },
];

export function PrintSettings() {
  const { user } = useAuth();
  const { settings, refreshSettings, updateCompanySettings } = useGlobalSettings();

  const [form, setForm] = useState<PrintForm>(pick(settings.company));
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(pick(settings.company));
  }, [settings.company]);

  if (user?.role !== 'ADMIN') {
    return <AdminOnly />;
  }

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      // Codes left without content are dropped rather than printed blank.
      await updateCompanySettings({ ...form, invoiceQrCodes: form.invoiceQrCodes.filter(q => q.data.trim()) });
      await refreshSettings();
      setStatusMsg({ ok: true, text: 'Print settings saved.' });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={pageCls}>
      <SettingsHeader />

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-4 space-y-4">
        <div className="border-b border-gray-200 dark:border-gray-700 pb-2">
          <h2 className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
            <FileText className="text-primary-600" size={16} /> Sale Invoice Printing
          </h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
            Language and footer note of printed sale invoices, for every till.
          </p>
        </div>

        <fieldset>
          <legend className={labelCls}>Invoice Language</legend>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-1">
            {LANGUAGES.map(l => (
              <label
                key={l.value}
                className={`flex items-start gap-2 p-2.5 rounded-md border cursor-pointer transition-colors ${
                  form.invoiceLanguage === l.value
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/30'
                    : 'border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
              >
                <input
                  type="radio"
                  name="invoiceLanguage"
                  value={l.value}
                  checked={form.invoiceLanguage === l.value}
                  onChange={() => setForm(f => ({ ...f, invoiceLanguage: l.value }))}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-xs font-semibold text-gray-900 dark:text-gray-100">{l.label}</span>
                  <span className="block text-[11px] text-gray-500 dark:text-gray-400">{l.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-2.5">
          <div>
            <label htmlFor="invoiceNote" className={labelCls}>Invoice Note (English invoice)</label>
            <textarea
              id="invoiceNote"
              rows={3}
              value={form.invoiceNote}
              onChange={e => setForm(f => ({ ...f, invoiceNote: e.target.value }))}
              className={textareaCls}
              placeholder="Thank you for shopping with us! Goods once sold can be returned within 7 days with original receipt."
            />
          </div>

          <div>
            <label htmlFor="invoiceNoteUrdu" className={labelCls}>Invoice Note (Urdu invoice)</label>
            <textarea
              id="invoiceNoteUrdu"
              rows={3}
              dir="rtl"
              lang="ur"
              value={form.invoiceNoteUrdu}
              onChange={e => setForm(f => ({ ...f, invoiceNoteUrdu: e.target.value }))}
              className={textareaCls}
              placeholder="خریداری کا شکریہ! فروخت شدہ مال اصل رسید کے ساتھ 7 دن میں واپس ہو سکتا ہے۔"
            />
          </div>
        </div>

        <div className="border-t border-gray-200 dark:border-gray-700 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
              <QrCode className="text-primary-600" size={15} /> QR Codes on the Invoice
            </h3>
            {form.invoiceQrCodes.length < MAX_INVOICE_QRS && (
              <button
                type="button"
                onClick={() => setForm(f => ({ ...f, invoiceQrCodes: [...f.invoiceQrCodes, { label: '', data: '', enabled: true }] }))}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700"
              >
                <Plus size={13} /> Add QR code
              </button>
            )}
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
            Printed side by side at the foot of every sale invoice, up to {MAX_INVOICE_QRS}: a payment account, your social media page, a review link. Switch a code off to stop printing it without losing it.
          </p>
          {form.invoiceQrCodes.length === 0 ? (
            <p className="text-[11px] text-gray-400 italic">No QR codes. Invoices print without them.</p>
          ) : (
            <div className="space-y-2">
              {form.invoiceQrCodes.map((q, i) => (
                <div key={i} className="grid grid-cols-1 md:grid-cols-[auto_14rem_1fr_auto] gap-2 items-end">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={q.enabled}
                    aria-label={`Print QR code ${i + 1} on invoices`}
                    title={q.enabled ? 'Printed on invoices. Click to turn off.' : 'Not printed. Click to turn on.'}
                    onClick={() => setForm(f => ({ ...f, invoiceQrCodes: f.invoiceQrCodes.map((x, j) => (j === i ? { ...x, enabled: !x.enabled } : x)) }))}
                    className={`mb-2 relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${q.enabled ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${q.enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                  </button>
                  <div>
                    <label htmlFor={`qr-label-${i}`} className={labelCls}>Caption</label>
                    <input
                      id={`qr-label-${i}`}
                      value={q.label}
                      maxLength={MAX_QR_LABEL}
                      onChange={e => setForm(f => ({ ...f, invoiceQrCodes: f.invoiceQrCodes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))}
                      placeholder={['Pay by JazzCash', 'Follow us on Instagram', 'Review us on Google'][i] ?? 'Caption'}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor={`qr-data-${i}`} className={labelCls}>QR content (link, account number or any text)</label>
                    <input
                      id={`qr-data-${i}`}
                      value={q.data}
                      maxLength={MAX_QR_DATA}
                      onChange={e => setForm(f => ({ ...f, invoiceQrCodes: f.invoiceQrCodes.map((x, j) => (j === i ? { ...x, data: e.target.value } : x)) }))}
                      placeholder={['JazzCash 0300-1234567, AAZ Store', 'https://instagram.com/yourshop', 'https://g.page/r/yourshop/review'][i] ?? ''}
                      className={inputCls}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, invoiceQrCodes: f.invoiceQrCodes.filter((_, j) => j !== i) }))}
                    title="Remove this QR code"
                    aria-label={`Remove QR code ${i + 1}`}
                    className="mb-0.5 p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-gray-200 dark:border-gray-700 pt-3 space-y-2">
          <h3 className="text-xs font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
            <Ticket className="text-primary-600" size={15} /> Lucky Draw Slips (coupon sales)
          </h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
            A sale with a coupon prints the invoice and lucky-draw slips for the box, with the customer's and coupon's
            details. It earns one entry per full multiple of the coupon's minimum bill (Rs 15,000 on a Rs 5,000 coupon = 3
            entries); a coupon without a minimum earns one.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-2.5">
            <div>
              <label htmlFor="luckyDrawCopies" className={labelCls}>Slips per entry</label>
              <input
                id="luckyDrawCopies"
                type="number"
                min={1}
                max={10}
                value={form.luckyDrawCopies}
                onChange={e => setForm(f => ({ ...f, luckyDrawCopies: Math.min(10, Math.max(1, Math.floor(Number(e.target.value) || 1))) }))}
                className={inputCls}
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.luckyDrawCut}
                onChange={e => setForm(f => ({ ...f, luckyDrawCut: e.target.checked }))}
              />
              Cut the paper between the invoice and each slip
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-gray-700">
          <div>
            {statusMsg && (
              <div className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border ${
                statusMsg.ok
                  ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800'
                  : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
              }`}>
                {statusMsg.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{statusMsg.text}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-md text-xs flex items-center gap-1.5 shadow-sm transition-colors"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
}
