import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, Loader2, Search, RefreshCw, Ticket } from 'lucide-react';
import { couponService } from '../services/pos.service';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { CustomerSearch } from '../components/ui/CustomerSearch';
import { ProductSearch } from '../components/ui/ProductSearch';
import { Toast, type ToastMessage } from '../components/ui/Toast';
import { fieldCls, labelCls, hintCls, sectionCls, legendCls, btnSecondaryCls, btnPrimaryCls } from '../components/ui/formClasses';
import type { Coupon, Customer } from '../types/pos';
import { dayOf, formatDay, promotionStatus, STATUS_STYLE, todayDay } from '../utils/promotionDisplay';
import { describeCoupon, giftLabel } from '../utils/coupons';

const iconBtn = 'p-1.5 rounded-md text-gray-500 dark:text-gray-400 transition-colors';


interface CouponForm {
  code: string;
  description: string;
  /** LUCKY_DRAW = no discount, the description is the prize; GIFT = an item from stock, free.
   *  Both are saved as a 0 fixed amount. */
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'LUCKY_DRAW' | 'GIFT';
  discountValue: string;
  maxDiscount: string;
  minPurchaseAmount: string;
  startDate: string;
  endDate: string;
  usageLimit: string;
  perCustomerLimit: string;
  customer: Pick<Customer, 'id' | 'name' | 'phone'> | null;
  gift: { id: number; label: string } | null;
  giftQty: string;
  active: boolean;
}

const emptyForm = (): CouponForm => ({
  code: '', description: '', discountType: 'FIXED_AMOUNT', discountValue: '', maxDiscount: '',
  minPurchaseAmount: '', startDate: todayDay(), endDate: todayDay(), usageLimit: '', perCustomerLimit: '',
  customer: null, gift: null, giftQty: '1', active: true,
});

const toForm = (c: Coupon): CouponForm => ({
  code: c.code,
  description: c.description ?? '',
  discountType: c.giftVariantId ? 'GIFT' : c.discountValue > 0 ? c.discountType : 'LUCKY_DRAW',
  discountValue: c.discountValue > 0 ? String(c.discountValue) : '',
  maxDiscount: c.maxDiscount != null ? String(c.maxDiscount) : '',
  minPurchaseAmount: c.minPurchaseAmount != null ? String(c.minPurchaseAmount) : '',
  startDate: dayOf(c.startDate),
  endDate: dayOf(c.endDate),
  usageLimit: c.usageLimit != null ? String(c.usageLimit) : '',
  perCustomerLimit: c.perCustomerLimit != null ? String(c.perCustomerLimit) : '',
  customer: c.customer ?? null,
  gift: c.giftVariant ? { id: c.giftVariant.id, label: giftLabel(c.giftVariant) ?? '' } : null,
  giftQty: String(c.giftQty ?? 1),
  active: c.active,
});

const noDiscount = (t: CouponForm['discountType']) => t === 'LUCKY_DRAW' || t === 'GIFT';

const toPayload = (f: CouponForm) => ({
  code: f.code,
  description: f.description || null,
  discountType: noDiscount(f.discountType) ? 'FIXED_AMOUNT' : f.discountType,
  discountValue: noDiscount(f.discountType) ? 0 : Number(f.discountValue),
  giftVariantId: f.discountType === 'GIFT' ? f.gift?.id ?? null : null,
  giftQty: Math.max(1, Math.floor(Number(f.giftQty) || 1)),
  maxDiscount: f.discountType === 'PERCENTAGE' && f.maxDiscount ? Number(f.maxDiscount) : null,
  minPurchaseAmount: f.minPurchaseAmount ? Number(f.minPurchaseAmount) : null,
  startDate: f.startDate,
  endDate: f.endDate,
  usageLimit: f.usageLimit ? Number(f.usageLimit) : null,
  perCustomerLimit: f.perCustomerLimit ? Number(f.perCustomerLimit) : null,
  customerId: f.customer?.id ?? null,
  active: f.active,
});

function usageText(c: Coupon): string {
  const used = c._count?.sales ?? 0;
  return c.usageLimit ? `${used} / ${c.usageLimit}` : `${used}`;
}

export function Coupons() {
  const [items, setItems] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState<Coupon | null>(null);
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  const [form, setForm] = useState<CouponForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((t: ToastMessage) => {
    setToast(t);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await couponService.list({ page: 1, pageSize: 500 });
      setItems(r.data ?? []);
    } catch {
      setItems([]);
      showToast({ type: 'error', msg: 'Could not load coupons' });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(c => !q || c.code.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q));
  }, [items, search]);

  const openEditor = (c: Coupon | 'new') => {
    setForm(c === 'new' ? emptyForm() : toForm(c));
    setEditing(c);
  };

  const f = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) => setForm(p => ({ ...p, [key]: value }));

  const save = async () => {
    if (!form.code.trim()) return showToast({ type: 'error', msg: 'Enter a coupon code' });
    if (form.discountType === 'GIFT') {
      if (!form.gift) return showToast({ type: 'error', msg: 'Pick the gift item' });
    } else if (form.discountType === 'LUCKY_DRAW') {
      if (!form.description.trim()) return showToast({ type: 'error', msg: 'Enter the lucky-draw prize' });
    } else if (!(Number(form.discountValue) > 0)) return showToast({ type: 'error', msg: 'Enter the discount' });
    if (form.endDate < form.startDate) return showToast({ type: 'error', msg: 'End date is before the start date' });
    setSaving(true);
    try {
      if (editing === 'new') await couponService.create(toPayload(form));
      else if (editing) await couponService.update(editing.id, toPayload(form));
      showToast({ type: 'success', msg: `Coupon ${form.code} saved` });
      setEditing(null);
      load();
    } catch (e: unknown) {
      showToast({ type: 'error', msg: e instanceof Error ? e.message : 'Could not save the coupon' });
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!confirm) return;
    try {
      await couponService.delete(confirm.id);
      showToast({ type: 'success', msg: `Deleted ${confirm.code}` });
      load();
    } catch (e: unknown) {
      showToast({ type: 'error', msg: e instanceof Error ? e.message : 'Could not delete the coupon' });
    } finally {
      setConfirm(null);
    }
  };

  return (
    <div className="form-desk flex flex-col gap-3 h-full">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-base font-semibold text-gray-900 dark:text-gray-100">Coupons</h1>
          <span className="text-xs text-gray-400 tabular-nums">{items.length} total</span>
        </div>
        <button onClick={() => openEditor('new')}
          className="h-8 inline-flex items-center gap-1.5 px-3 text-[13px] font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-md">
          <Plus size={14} /> New coupon
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden flex flex-col min-h-0">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="relative w-64 max-w-full">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search coupons" aria-label="Search coupons"
              className={`${fieldCls} !pl-8`} />
          </div>
          <button onClick={load} title="Refresh" aria-label="Refresh" className={`${iconBtn} ml-auto hover:bg-gray-100 dark:hover:bg-gray-700`}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="overflow-auto">
          {loading && items.length === 0 ? (
            <div className="flex justify-center py-16"><Loader2 size={18} className="text-primary-600 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center">
              <Ticket size={22} className="mx-auto text-gray-300" />
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{items.length === 0 ? 'No coupons yet' : 'No coupons match'}</p>
              {items.length === 0 && (
                <button onClick={() => openEditor('new')} className="mt-2 text-[13px] font-medium text-primary-600 hover:text-primary-700">
                  Create the first one
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left">
                  <th>Code</th>
                  <th className="text-right">Discount</th>
                  <th className="text-right">Min bill</th>
                  <th>Customer</th>
                  <th className="text-right">Used</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th className="w-px" />
                </tr>
              </thead>
              <tbody>
                {rows.map(c => {
                  const st = promotionStatus(c);
                  const usedUp = c.usageLimit != null && (c._count?.sales ?? 0) >= c.usageLimit;
                  return (
                    <tr key={c.id} onDoubleClick={() => openEditor(c)} className="cursor-default select-none">
                      <td className="font-mono font-semibold text-gray-900 dark:text-gray-100" title={c.description || undefined}>{c.code}</td>
                      <td className="text-right tabular-nums whitespace-nowrap">{describeCoupon({ ...c, giftName: giftLabel(c.giftVariant) })}</td>
                      <td className="text-right tabular-nums">{c.minPurchaseAmount ? c.minPurchaseAmount.toLocaleString('en-PK') : '—'}</td>
                      <td className="text-gray-600 dark:text-gray-300 whitespace-nowrap">{c.customer?.name ?? 'Anyone'}</td>
                      <td className={`text-right tabular-nums ${usedUp ? 'text-red-600 dark:text-red-400 font-medium' : ''}`}>{usageText(c)}</td>
                      <td className="tabular-nums text-gray-700 dark:text-gray-300 whitespace-nowrap">
                        {formatDay(c.startDate)} – {formatDay(c.endDate)}
                      </td>
                      <td>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_STYLE[st.status].text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_STYLE[st.status].dot}`} />
                          {usedUp ? 'Used up' : STATUS_STYLE[st.status].label}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-0.5">
                          <button onClick={() => openEditor(c)} title="Edit" aria-label={`Edit ${c.code}`}
                            className={`${iconBtn} hover:text-primary-600 hover:bg-primary-50 dark:hover:text-primary-400 dark:hover:bg-primary-500/10`}>
                            <Pencil size={14} />
                          </button>
                          <button onClick={() => setConfirm(c)} title="Delete" aria-label={`Delete ${c.code}`}
                            className={`${iconBtn} hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-500/10`}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'New coupon' : `Edit ${form.code}`} size="2xl">
        <div className="space-y-4">
          <fieldset className={sectionCls}>
            <legend className={legendCls}>Coupon</legend>
            <div>
              <label htmlFor="cp-code" className={labelCls}>Code *</label>
              <input id="cp-code" value={form.code} onChange={e => f('code', e.target.value.toUpperCase().replace(/\s+/g, ''))}
                placeholder="EID500" className={`${fieldCls} font-mono uppercase`} />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label htmlFor="cp-desc" className={labelCls}>{form.discountType === 'LUCKY_DRAW' ? 'Prize *' : 'Description'}</label>
              <input id="cp-desc" value={form.description} onChange={e => f('description', e.target.value)}
                placeholder={form.discountType === 'LUCKY_DRAW' ? 'Motorbike' : 'Eid offer'} className={fieldCls} />
            </div>
          </fieldset>

          <fieldset className={sectionCls}>
            <legend className={legendCls}>Discount</legend>
            <div className="col-span-2">
              <label htmlFor="cp-type" className={labelCls}>Type</label>
              <select id="cp-type" value={form.discountType} onChange={e => f('discountType', e.target.value as CouponForm['discountType'])} className={fieldCls}>
                <option value="FIXED_AMOUNT">Fixed amount (Rs)</option>
                <option value="PERCENTAGE">Percentage of bill (%)</option>
                <option value="LUCKY_DRAW">Lucky draw only (gift prize, no discount)</option>
                <option value="GIFT">Free gift from inventory</option>
              </select>
            </div>
            {!noDiscount(form.discountType) && (
              <div>
                <label htmlFor="cp-value" className={labelCls}>{form.discountType === 'PERCENTAGE' ? 'Percent *' : 'Amount (Rs) *'}</label>
                <input id="cp-value" type="number" min={0} max={form.discountType === 'PERCENTAGE' ? 100 : undefined} step="0.01"
                  value={form.discountValue} onChange={e => f('discountValue', e.target.value)} className={fieldCls} />
              </div>
            )}
            {form.discountType === 'PERCENTAGE' && (
              <div>
                <label htmlFor="cp-max" className={labelCls}>Max discount (Rs)</label>
                <input id="cp-max" type="number" min={0} step="0.01" value={form.maxDiscount} onChange={e => f('maxDiscount', e.target.value)}
                  placeholder="No cap" className={fieldCls} />
              </div>
            )}
            {form.discountType === 'GIFT' && (
              <>
                <div className="col-span-2 sm:col-span-3">
                  <span className={labelCls}>Gift item *</span>
                  {form.gift ? (
                    <div className="flex items-center justify-between gap-2 h-8 px-2.5 rounded-md border border-gray-300 dark:border-gray-600 text-[13px]">
                      <span className="truncate">{form.gift.label}</span>
                      <button type="button" onClick={() => f('gift', null)} className="text-xs text-primary-600 hover:text-primary-700">Change</button>
                    </div>
                  ) : (
                    <ProductSearch
                      placeholder="Search the item to give free"
                      onSelect={v => f('gift', { id: v.id, label: giftLabel(v.product ? { name: v.name, product: v.product } : null) ?? v.name })}
                    />
                  )}
                </div>
                <div>
                  <label htmlFor="cp-gift-qty" className={labelCls}>Quantity</label>
                  <input id="cp-gift-qty" type="number" min={1} step={1} value={form.giftQty} onChange={e => f('giftQty', e.target.value)} className={fieldCls} />
                </div>
                <p className={`col-span-full -mt-1.5 ${hintCls}`}>Given free when the bill reaches the minimum: it comes off stock and its cost counts in profit.</p>
              </>
            )}
          </fieldset>

          <fieldset className={sectionCls}>
            <legend className={legendCls}>Validity and limits</legend>
            <div>
              <label htmlFor="cp-start" className={labelCls}>Valid from *</label>
              <input id="cp-start" type="date" value={form.startDate} onChange={e => f('startDate', e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label htmlFor="cp-end" className={labelCls}>Valid until *</label>
              <input id="cp-end" type="date" value={form.endDate} onChange={e => f('endDate', e.target.value)} className={fieldCls} />
            </div>
            <div>
              <label htmlFor="cp-limit" className={labelCls}>Total uses</label>
              <input id="cp-limit" type="number" min={1} step={1} value={form.usageLimit} onChange={e => f('usageLimit', e.target.value)}
                placeholder="Unlimited" className={fieldCls} />
            </div>
            <div>
              <label htmlFor="cp-per" className={labelCls}>Uses per customer</label>
              <input id="cp-per" type="number" min={1} step={1} value={form.perCustomerLimit} onChange={e => f('perCustomerLimit', e.target.value)}
                placeholder="Unlimited" className={fieldCls} />
            </div>
            <div>
              <label htmlFor="cp-min" className={labelCls}>Minimum bill (Rs)</label>
              <input id="cp-min" type="number" min={0} step="0.01" value={form.minPurchaseAmount} onChange={e => f('minPurchaseAmount', e.target.value)}
                placeholder="None" className={fieldCls} />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <span className={labelCls}>Only for customer</span>
              <CustomerSearch value={form.customer as Customer | null} onSelect={c => f('customer', c)} placeholder="Anyone (search to restrict)" />
            </div>
            <p className={`col-span-full -mt-1.5 ${hintCls}`}>The minimum bill also sets lucky-draw entries: one per full multiple of it.</p>
          </fieldset>
        </div>

        <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-gray-200 dark:border-gray-700">
          <label className="inline-flex items-center gap-2 text-[13px] text-gray-700 dark:text-gray-300 cursor-pointer select-none">
            <input type="checkbox" checked={form.active} onChange={e => f('active', e.target.checked)} className="w-3.5 h-3.5 accent-primary-600" /> Active
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(null)}
              className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={save} disabled={saving}
              className={btnPrimaryCls}>
              {saving && <Loader2 size={13} className="animate-spin" />} Save coupon
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!confirm} title="Delete coupon"
        message={confirm ? `Delete coupon ${confirm.code}? A coupon already used on sales can't be deleted — switch it off instead.` : ''}
        variant="danger" confirmLabel="Delete" onConfirm={del} onCancel={() => setConfirm(null)} />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
