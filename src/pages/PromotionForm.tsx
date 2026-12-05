import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Save, Search, X, Trash2 } from 'lucide-react';
import { listPath } from '../hooks/useListParams';
import { promotionService, productService, brandService, categoryService } from '../services/pos.service';
import { Toast, type ToastMessage } from '../components/ui/Toast';
import type { Brand, Category, Product, Promotion } from '../types/pos';
import { describeCondition, describeScope, promotionStatus, STATUS_STYLE, summarize, todayDay, dayOf } from '../utils/promotionDisplay';

// ─── Styles ─────────────────────────────────────────────────────────────────
const card = 'bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700';
const lbl = 'text-[11px] font-medium text-gray-500 dark:text-gray-400 block mb-1';
const err = 'mt-1 text-[11px] text-red-600 dark:text-red-400';
const fmt = (n: number) => `Rs ${n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const CONDITIONS = [
  { value: 'ALL_CUSTOMERS', label: 'Everyone' },
  { value: 'MINIMUM_PURCHASE', label: 'Bill reaches a minimum' },
  { value: 'REPEAT_CUSTOMERS', label: 'Repeat customers' },
  { value: 'PRODUCT_SPECIFIC', label: 'Chosen items only' },
] as const;

type Tab = 'general' | 'products';
type Condition = Promotion['conditionType'];
type DiscountType = Promotion['discountType'];

interface SelectedItem {
  variantId: number;
  productName: string;
  variantName: string;
  barcode: string;
  price: number;
}

interface FormState {
  name: string;
  description: string;
  discountType: DiscountType;
  discountValue: string;
  conditionType: Condition;
  minPurchaseAmount: string;
  startDate: string;
  endDate: string;
  active: boolean;
}

// ─── Segmented control ──────────────────────────────────────────────────────
function Segmented<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex h-8 p-0.5 rounded-md bg-gray-100 dark:bg-gray-900/60 w-full" role="radiogroup">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`flex-1 px-2.5 text-xs rounded font-medium transition-colors whitespace-nowrap ${value === o.value
            ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-[var(--shadow-sm)]'
            : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ─── Products picker ────────────────────────────────────────────────────────
function ProductPicker({ selected, onToggle, onSetMany, onClear, emptyHint }: {
  selected: Map<number, SelectedItem>;
  onToggle: (item: SelectedItem) => void;
  onSetMany: (items: SelectedItem[], on: boolean) => void;
  onClear: () => void;
  emptyHint: string;
}) {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [brandId, setBrandId] = useState<number | ''>('');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);

  useEffect(() => {
    Promise.all([categoryService.list({ pageSize: 500 }), brandService.list({ pageSize: 500 })])
      .then(([c, b]) => { setCategories(c.data ?? []); setBrands(b.data ?? []); })
      .catch(() => { });
  }, []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params: Record<string, unknown> = { pageSize: 100 };
        if (search.trim()) params.q = search.trim();
        if (categoryId) params.categoryId = categoryId;
        if (brandId) params.brandId = brandId;
        const r = await productService.list(params);
        setProducts(r.data ?? []);
      } catch { setProducts([]); }
      finally { setLoading(false); }
    }, 250);
    return () => clearTimeout(timer);
  }, [search, categoryId, brandId]);

  const rows: SelectedItem[] = useMemo(() => products.flatMap(p => (p.variants ?? []).map(v => ({
    variantId: v.id, productName: p.name, variantName: v.name, barcode: v.barcode, price: v.price,
  }))), [products]);

  const allVisibleOn = rows.length > 0 && rows.every(r => selected.has(r.variantId));
  const someVisibleOn = rows.some(r => selected.has(r.variantId));
  const selectedList = [...selected.values()];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] gap-3 min-h-0">
      {/* Available */}
      <div className={`${card} flex flex-col overflow-hidden h-[calc(100vh-230px)] min-h-[380px]`}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or barcode" className="w-full !pl-8" autoFocus />
          </div>
          <select value={categoryId} onChange={e => setCategoryId(e.target.value ? Number(e.target.value) : '')} className="w-40">
            <option value="">All categories</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={brandId} onChange={e => setBrandId(e.target.value ? Number(e.target.value) : '')} className="w-40">
            <option value="">All brands</option>
            {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="flex-1 overflow-auto">
          {loading && rows.length === 0 ? (
            <div className="flex justify-center py-12"><Loader2 size={16} className="text-primary-600 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="text-center text-[13px] text-gray-400 py-12">No products found</p>
          ) : (
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 z-10">
                <tr className="text-left">
                  <th className="w-8">
                    <input type="checkbox" aria-label="Select all shown" checked={allVisibleOn}
                      ref={el => { if (el) el.indeterminate = someVisibleOn && !allVisibleOn; }}
                      onChange={() => onSetMany(rows, !allVisibleOn)}
                      className="w-3.5 h-3.5 accent-primary-600 align-middle" />
                  </th>
                  <th>Product</th>
                  <th>Variant</th>
                  <th>Barcode</th>
                  <th className="text-right">Price</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const on = selected.has(r.variantId);
                  return (
                    <tr key={r.variantId} onClick={() => onToggle(r)}
                      className={`cursor-default select-none ${on ? '[&>td]:!bg-primary-50/70 dark:[&>td]:!bg-primary-500/10' : ''}`}>
                      <td>
                        <input type="checkbox" checked={on} readOnly tabIndex={-1}
                          className="w-3.5 h-3.5 accent-primary-600 align-middle pointer-events-none" />
                      </td>
                      <td className="text-gray-900 dark:text-gray-100 max-w-[260px] truncate">{r.productName}</td>
                      <td className="text-gray-500 dark:text-gray-400 whitespace-nowrap">{r.variantName}</td>
                      <td className="font-mono text-xs text-gray-400 whitespace-nowrap">{r.barcode}</td>
                      <td className="text-right tabular-nums text-gray-700 dark:text-gray-300 whitespace-nowrap">{fmt(r.price)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-3 py-1.5 border-t border-gray-200 dark:border-gray-700 text-[11px] text-gray-400 tabular-nums">
          {rows.length} shown{rows.length >= 100 ? ' (first 100 — refine the search)' : ''}
        </div>
      </div>

      {/* Selected */}
      <div className={`${card} flex flex-col overflow-hidden h-[calc(100vh-230px)] min-h-[380px]`}>
        <div className="flex items-center justify-between px-3 h-[49px] border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100">
            Selected <span className="font-normal text-gray-400 tabular-nums">({selected.size})</span>
          </h3>
          {selected.size > 0 && (
            <button onClick={onClear} className="text-xs text-gray-500 hover:text-red-600 inline-flex items-center gap-1">
              <Trash2 size={12} /> Clear all
            </button>
          )}
        </div>
        <div className="flex-1 overflow-auto">
          {selectedList.length === 0 ? (
            <p className="text-center text-[13px] text-gray-400 py-12 px-6">{emptyHint}</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700/70">
              {selectedList.map(s => (
                <li key={s.variantId} className="group flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 dark:hover:bg-white/[0.025]">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-gray-900 dark:text-gray-100 truncate">
                      {s.productName}<span className="text-gray-400"> · {s.variantName}</span>
                    </p>
                    <p className="text-[11px] font-mono text-gray-400">{s.barcode}</p>
                  </div>
                  <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{fmt(s.price)}</span>
                  <button onClick={() => onToggle(s)} title="Remove"
                    className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10">
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Editor ─────────────────────────────────────────────────────────────────
export function PromotionForm({ initialTab = 'general' }: { initialTab?: Tab }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isEdit = !!id;
  const today = todayDay();

  const [tab, setTab] = useState<Tab>(initialTab);
  const [form, setForm] = useState<FormState>({
    name: '', description: '', discountType: 'PERCENTAGE', discountValue: '',
    conditionType: 'ALL_CUSTOMERS', minPurchaseAmount: '', startDate: today, endDate: today, active: true,
  });
  const [selected, setSelected] = useState<Map<number, SelectedItem>>(new Map());
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((t: ToastMessage) => {
    setToast(t);
    setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    promotionService.get(Number(id)).then(p => {
      setForm({
        name: p.name, description: p.description ?? '',
        discountType: p.discountType, discountValue: String(p.discountValue),
        conditionType: p.conditionType, minPurchaseAmount: p.minPurchaseAmount ? String(p.minPurchaseAmount) : '',
        startDate: dayOf(p.startDate), endDate: dayOf(p.endDate), active: p.active,
      });
      setSelected(new Map((p.promotionItems ?? []).map(pi => [pi.variantId, {
        variantId: pi.variantId,
        productName: pi.variant?.product?.name ?? `Product #${pi.variant?.productId ?? '?'}`,
        variantName: pi.variant?.name ?? '',
        barcode: pi.variant?.barcode ?? '',
        price: pi.variant?.price ?? 0,
      }])));
    }).catch(() => navigate(listPath('/promotions')))
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate]);

  const f = <K extends keyof FormState>(key: K, val: FormState[K]) => setForm(p => ({ ...p, [key]: val }));

  // What the promotion looks like right now, for the summary and validation.
  const draft = useMemo(() => ({
    discountType: form.discountType,
    discountValue: Number(form.discountValue) || 0,
    conditionType: form.conditionType,
    minPurchaseAmount: Number(form.minPurchaseAmount) || 0,
    active: form.active,
    startDate: form.startDate,
    endDate: form.endDate,
    promotionItems: [...selected.keys()].map(variantId => ({ variantId })),
  }), [form, selected]);

  const errors = useMemo(() => {
    const e: Partial<Record<'name' | 'value' | 'min' | 'dates' | 'items', string>> = {};
    if (!form.name.trim()) e.name = 'Enter a name';
    const v = Number(form.discountValue);
    if (!(v > 0)) e.value = 'Enter a value above 0';
    else if (form.discountType === 'PERCENTAGE' && v > 100) e.value = 'A percentage cannot exceed 100';
    if (form.conditionType === 'MINIMUM_PURCHASE' && !(Number(form.minPurchaseAmount) > 0)) e.min = 'Enter the minimum bill';
    if (!form.startDate || !form.endDate) e.dates = 'Choose both dates';
    else if (form.endDate < form.startDate) e.dates = 'The end date is before the start date';
    if (form.conditionType === 'PRODUCT_SPECIFIC' && selected.size === 0) e.items = 'Choose at least one item';
    return e;
  }, [form, selected]);
  const generalErrors = ['name', 'value', 'min', 'dates'].some(k => k in errors);

  const save = useCallback(async () => {
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      setTab(generalErrors ? 'general' : 'products');
      showToast({ type: 'error', msg: Object.values(errors)[0]! });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        conditionType: form.conditionType,
        minPurchaseAmount: form.conditionType === 'MINIMUM_PURCHASE' ? Number(form.minPurchaseAmount) : null,
        startDate: form.startDate,
        endDate: form.endDate,
        active: form.active,
        variantIds: [...selected.keys()],
      };
      if (isEdit) await promotionService.update(Number(id), payload);
      else await promotionService.create(payload);
      navigate(listPath('/promotions'), {
        state: { toast: { type: 'success', msg: isEdit ? `Saved "${payload.name}"` : `Created "${payload.name}"` } },
      });
    } catch (e: unknown) {
      const ae = e as { error?: string | { message?: string }; message?: string };
      showToast({
        type: 'error',
        msg: (typeof ae?.error === 'string' ? ae.error : ae?.error?.message) ?? ae?.message ?? 'Could not save the promotion',
      });
    } finally {
      setSaving(false);
    }
  }, [errors, generalErrors, form, selected, isEdit, id, navigate, showToast]);

  // Desktop shortcuts: Ctrl+S saves, Esc goes back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!saving) save(); }
      else if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) navigate(listPath('/promotions'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, saving, navigate]);

  useEffect(() => { if (!loading && tab === 'general' && !isEdit) nameRef.current?.focus(); }, [loading, tab, isEdit]);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 size={22} className="text-primary-600 animate-spin" /></div>;
  }

  const st = promotionStatus(draft);
  const showErr = (k: keyof typeof errors) => showErrors && errors[k] ? <p className={err}>{errors[k]}</p> : null;
  const invalid = (k: keyof typeof errors) => (showErrors && errors[k] ? '!border-red-400' : '');
  const emptyHint = form.conditionType === 'PRODUCT_SPECIFIC'
    ? 'Choose the items this promotion applies to.'
    : form.discountType === 'FIXED_AMOUNT'
      ? 'No items chosen — the amount comes off the whole bill.'
      : 'No items chosen — applies to every product.';

  return (
    <div className="form-desk flex flex-col gap-3 pb-4">
      {/* Title bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button onClick={() => navigate(listPath('/promotions'))} title="Back (Esc)"
            className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400">
            <ArrowLeft size={16} />
          </button>
          <h1 className="text-base font-semibold text-gray-900 dark:text-gray-100 truncate">
            {isEdit ? form.name || 'Promotion' : 'New promotion'}
          </h1>
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_STYLE[st.status].text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${STATUS_STYLE[st.status].dot}`} />
            {STATUS_STYLE[st.status].label}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => navigate(listPath('/promotions'))}
            className="h-8 px-3 text-[13px] border border-gray-300 dark:border-gray-600 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">
            Cancel
          </button>
          <button onClick={save} disabled={saving} title="Save (Ctrl+S)"
            className="h-8 inline-flex items-center gap-1.5 px-3.5 text-[13px] font-medium bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-md">
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            {isEdit ? 'Save' : 'Create'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-end gap-1 border-b border-gray-200 dark:border-gray-700" role="tablist">
        {([['general', 'General'], ['products', 'Items']] as const).map(([key, label]) => {
          const hasError = showErrors && (key === 'general' ? generalErrors : !!errors.items);
          return (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`-mb-px h-9 px-3.5 text-[13px] font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 ${tab === key
                ? 'border-primary-600 text-gray-900 dark:text-gray-100'
                : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'}`}>
              {label}
              {key === 'products' && <span className="text-[11px] tabular-nums text-gray-400">{selected.size || 'All'}</span>}
              {hasError && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
            </button>
          );
        })}
      </div>

      {tab === 'general' ? (
        <div className={`${card} max-w-6xl`}>
          <div className="p-4 grid grid-cols-12 gap-x-3 gap-y-3">
            {/* Row 1 — identity */}
            <div className="col-span-12 md:col-span-4">
              <label className={lbl}>Name *</label>
              <input ref={nameRef} value={form.name} onChange={e => f('name', e.target.value)} className={`w-full ${invalid('name')}`} maxLength={80} />
              {showErr('name')}
            </div>
            <div className="col-span-12 md:col-span-8">
              <label className={lbl}>Description</label>
              <input value={form.description} onChange={e => f('description', e.target.value)} className="w-full" maxLength={200} />
            </div>

            {/* Row 2 — the rule */}
            <div className="col-span-12 sm:col-span-6 md:col-span-3">
              <label className={lbl}>Discount type</label>
              <Segmented value={form.discountType} onChange={v => f('discountType', v)}
                options={[{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED_AMOUNT', label: 'Fixed amount' }]} />
            </div>
            <div className="col-span-6 sm:col-span-3 md:col-span-2">
              <label className={lbl}>Value *</label>
              <div className="relative">
                <input type="number" min={0} step="0.01" value={form.discountValue}
                  onChange={e => f('discountValue', e.target.value)}
                  className={`w-full tabular-nums !pr-9 ${invalid('value')}`} />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">
                  {form.discountType === 'PERCENTAGE' ? '%' : 'Rs'}
                </span>
              </div>
              {showErr('value')}
            </div>
            <div className="col-span-6 sm:col-span-3 md:col-span-3">
              <label className={lbl}>Condition</label>
              <select value={form.conditionType} onChange={e => f('conditionType', e.target.value as Condition)} className="w-full">
                {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            {form.conditionType === 'MINIMUM_PURCHASE' && (
              <div className="col-span-6 sm:col-span-3 md:col-span-2">
                <label className={lbl}>Minimum bill *</label>
                <div className="relative">
                  <input type="number" min={0} step="1" value={form.minPurchaseAmount}
                    onChange={e => f('minPurchaseAmount', e.target.value)}
                    className={`w-full tabular-nums !pr-9 ${invalid('min')}`} />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">Rs</span>
                </div>
                {showErr('min')}
              </div>
            )}
            {form.conditionType === 'PRODUCT_SPECIFIC' && (
              <div className="col-span-6 sm:col-span-3 md:col-span-2">
                <label className={lbl}>Items *</label>
                <button type="button" onClick={() => setTab('products')}
                  className={`w-full h-8 px-2.5 text-[13px] text-left rounded-md border truncate ${showErrors && errors.items
                    ? 'border-red-400 text-red-600'
                    : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>
                  {selected.size > 0 ? `${selected.size} chosen…` : 'Choose…'}
                </button>
              </div>
            )}

            {/* Row 3 — when (always starts its own row) */}
            <div className="col-span-6 sm:col-span-3 md:col-span-2 sm:col-start-1 md:col-start-1">
              <label className={lbl}>Starts</label>
              <input type="date" value={form.startDate} onChange={e => f('startDate', e.target.value)} className={`w-full ${invalid('dates')}`} />
            </div>
            <div className="col-span-6 sm:col-span-3 md:col-span-2">
              <label className={lbl}>Ends</label>
              <input type="date" value={form.endDate} min={form.startDate} onChange={e => f('endDate', e.target.value)} className={`w-full ${invalid('dates')}`} />
            </div>
            <div className="col-span-12 sm:col-span-3 md:col-span-2 flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-[13px] text-gray-700 dark:text-gray-300 cursor-pointer select-none">
                <input type="checkbox" checked={form.active} onChange={e => f('active', e.target.checked)} className="w-3.5 h-3.5 accent-primary-600" />
                Active
              </label>
            </div>
            {showErrors && errors.dates && <div className="col-span-12 -mt-2"><p className={err}>{errors.dates}</p></div>}
          </div>

          {/* Summary — what the till will do */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 border-t border-gray-100 dark:border-gray-700/70 bg-gray-50/70 dark:bg-gray-900/30 rounded-b-lg text-[13px]">
            <span className="text-gray-800 dark:text-gray-200 min-w-0 flex-1 truncate" title={summarize(draft)}>{summarize(draft)}</span>
            <span className="text-gray-400 whitespace-nowrap">{describeScope(draft)} · {describeCondition(draft)}</span>
            <span className={`whitespace-nowrap font-medium ${STATUS_STYLE[st.status].text}`}>
              {STATUS_STYLE[st.status].label} <span className="font-normal text-gray-400">· {st.hint.toLowerCase()}</span>
            </span>
          </div>
        </div>
      ) : (
        <ProductPicker
          selected={selected}
          emptyHint={emptyHint}
          onToggle={item => setSelected(prev => {
            const next = new Map(prev);
            if (next.has(item.variantId)) next.delete(item.variantId); else next.set(item.variantId, item);
            return next;
          })}
          onSetMany={(items, on) => setSelected(prev => {
            const next = new Map(prev);
            for (const it of items) { if (on) next.set(it.variantId, it); else next.delete(it.variantId); }
            return next;
          })}
          onClear={() => setSelected(new Map())}
        />
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
