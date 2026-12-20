import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Loader2, ArrowLeft, Save, CheckCircle2, XCircle, Printer } from 'lucide-react';
import { Pagination } from '../components/ui/Pagination';
import { Modal } from '../components/ui/Modal';
import { ProductSearch } from '../components/ui/ProductSearch';
import { stockAuditService, categoryService, brandService } from '../services/pos.service';
import { useAuth } from '../contexts';
import type { Brand, Category, ProductVariant, StockAudit } from '../types/pos';

const STATUS_STYLE: Record<StockAudit['status'], string> = {
  DRAFT: 'bg-amber-100 text-amber-700',
  COMPLETED: 'bg-green-100 text-green-700',
  CANCELLED: 'bg-gray-100 text-gray-600',
};
const input = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500';
const btn = 'flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg disabled:opacity-50';
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function StockAudits() {
  const navigate = useNavigate();
  const [items, setItems] = useState<StockAudit[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<{ note: string; categoryId?: number; brandId?: number }>({ note: '' });
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [saving, setSaving] = useState(false);
  const PAGE_SIZE = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await stockAuditService.list({ page, pageSize: PAGE_SIZE }); setItems(r.data); setTotal(r.pagination.total); }
    catch { setItems([]); } finally { setLoading(false); }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const openNew = async () => {
    setForm({ note: '' });
    setModal(true);
    if (!categories.length) categoryService.listAll().then(setCategories).catch(() => { });
    if (!brands.length) brandService.listAll().then(setBrands).catch(() => { });
  };

  const create = async () => {
    setSaving(true);
    try {
      const audit = await stockAuditService.create({ note: form.note || undefined, categoryId: form.categoryId, brandId: form.brandId });
      navigate(`/stock-audits/${audit.id}`);
    } catch (e) { alert(errMsg(e)); } finally { setSaving(false); }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">Stock Audits</h1>
        <button onClick={openNew} className={`${btn} bg-primary-600 hover:bg-primary-700 text-white`}><Plus size={14} /> New Audit</button>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-x-auto">
        {loading ? <div className="flex justify-center py-10"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>
          : items.length === 0 ? <p className="text-center text-gray-400 py-10 text-sm">No stock audits yet</p>
            : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
                    <th className="px-4 py-2">Ref</th>
                    <th className="px-4 py-2">Started</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Note</th>
                    <th className="px-4 py-2 text-right">Counted</th>
                    <th className="px-4 py-2 text-right">Net variance</th>
                    <th className="px-4 py-2 text-right">Value</th>
                    <th className="px-4 py-2">By</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((a) => (
                    <tr key={a.id} onClick={() => navigate(`/stock-audits/${a.id}`)}
                      className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer">
                      <td className="px-4 py-2.5 font-medium text-primary-600">{a.reference}</td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs">{new Date(a.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-2.5"><span className={`text-xs px-1.5 py-0.5 rounded-full ${STATUS_STYLE[a.status]}`}>{a.status}</span></td>
                      <td className="px-4 py-2.5 text-gray-500">{a.note ?? '—'}</td>
                      <td className="px-4 py-2.5 text-right">{a.summary?.countedItems ?? 0} / {a.summary?.totalItems ?? 0}</td>
                      <td className="px-4 py-2.5 text-right font-medium">{signed(a.summary?.netVarianceQty ?? 0)}</td>
                      <td className="px-4 py-2.5 text-right">{money(a.summary?.netVarianceValue ?? 0)}</td>
                      <td className="px-4 py-2.5 text-gray-500">{a.createdBy?.name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        {totalPages > 1 && (
          <Pagination currentPage={page} totalPages={totalPages} totalItems={total} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
        )}
      </div>
      <Modal open={modal} onClose={() => setModal(false)} title="New Stock Audit" size="sm">
        <div className="space-y-3">
          <p className="text-xs text-gray-500">Current stock of every active product in scope is snapshotted now. Sales made while you count are handled automatically.</p>
          <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Category</label>
            <select value={form.categoryId ?? ''} onChange={e => setForm(p => ({ ...p, categoryId: e.target.value ? Number(e.target.value) : undefined }))} className={input}>
              <option value="">All categories</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Brand</label>
            <select value={form.brandId ?? ''} onChange={e => setForm(p => ({ ...p, brandId: e.target.value ? Number(e.target.value) : undefined }))} className={input}>
              <option value="">All brands</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Note</label>
            <input value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} placeholder="e.g. Month-end count, Shelf A" className={input} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setModal(false)} className={`${btn} border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700`}>Cancel</button>
            <button onClick={create} disabled={saving} className={`${btn} bg-primary-600 hover:bg-primary-700 text-white`}>
              {saving && <Loader2 size={13} className="animate-spin" />} Start Audit
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

type Filter = 'all' | 'uncounted' | 'variance';

export function StockAuditDetail() {
  const { id } = useParams<{ id: string }>();
  const auditId = Number(id);
  const { user } = useAuth();
  const [audit, setAudit] = useState<StockAudit | null>(null);
  const [loading, setLoading] = useState(true);
  /** Unsaved counts by productId; '' clears a count. */
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setAudit(await stockAuditService.get(auditId)); setEdits({}); }
    catch { setAudit(null); } finally { setLoading(false); }
  }, [auditId]);

  useEffect(() => { load(); }, [load]);

  const editable = audit?.status === 'DRAFT';
  const canApprove = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const dirty = Object.keys(edits).length > 0;

  const counted = (productId: number, saved: number | null): number | null => {
    if (!(productId in edits)) return saved;
    const v = edits[productId];
    return v === '' ? null : Number(v);
  };

  // Filter on saved counts, so a row does not vanish mid-typing (typing "1" of "15" under Uncounted).
  const rows = useMemo(() => (audit?.items ?? []).filter(it => filter === 'all'
    || (filter === 'uncounted' ? it.countedQty === null : it.countedQty !== null && it.countedQty !== it.systemQty)
  ).map(it => {
    const c = counted(it.productId, it.countedQty);
    return { ...it, current: c, variance: c === null ? null : c - it.systemQty };
  }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audit, edits, filter]);

  // Scanning adds one of that pack size (a dozen barcode adds 12).
  const onScan = (v: ProductVariant) => {
    const item = audit?.items?.find(i => i.productId === v.productId);
    if (!item) { alert(`${v.product?.name ?? v.name} is not part of this audit`); return; }
    const prev = counted(item.productId, item.countedQty) ?? 0;
    setEdits(e => ({ ...e, [item.productId]: String(prev + (v.factor || 1)) }));
  };

  const save = async () => {
    const items = Object.entries(edits).map(([pid, v]) => ({ productId: Number(pid), countedQty: v === '' ? null : Number(v) }));
    if (items.some(i => i.countedQty !== null && (!Number.isInteger(i.countedQty) || i.countedQty < 0))) {
      alert('Counts must be whole numbers, 0 or more');
      return false;
    }
    setBusy(true);
    try { await stockAuditService.saveCounts(auditId, items); await load(); return true; }
    catch (e) { alert(errMsg(e)); return false; } finally { setBusy(false); }
  };

  const complete = async () => {
    if (dirty && !(await save())) return;
    if (!confirm('Post all counted variances to stock? This cannot be undone. Uncounted products are left unchanged.')) return;
    setBusy(true);
    try { await stockAuditService.complete(auditId); await load(); }
    catch (e) { alert(errMsg(e)); } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!confirm('Cancel this audit? No stock will change.')) return;
    setBusy(true);
    try { await stockAuditService.cancel(auditId); await load(); }
    catch (e) { alert(errMsg(e)); } finally { setBusy(false); }
  };

  if (loading && !audit) return <div className="flex justify-center py-10"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>;
  if (!audit) return <p className="text-center text-gray-400 py-10 text-sm">Stock audit not found</p>;

  const s = audit.summary;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link to="/stock-audits" className="text-gray-500 hover:text-gray-700 print:hidden" aria-label="Back"><ArrowLeft size={18} /></Link>
          <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">Stock Audit {audit.reference}</h1>
          <span className={`text-xs px-1.5 py-0.5 rounded-full ${STATUS_STYLE[audit.status]}`}>{audit.status}</span>
        </div>
        <div className="flex gap-2 print:hidden">
          {editable && <>
            <button onClick={cancel} disabled={busy} className={`${btn} border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300`}><XCircle size={14} /> Cancel Audit</button>
            <button onClick={save} disabled={busy || !dirty} className={`${btn} border border-primary-600 text-primary-600`}><Save size={14} /> Save Counts</button>
            {canApprove && <button onClick={complete} disabled={busy} className={`${btn} bg-primary-600 hover:bg-primary-700 text-white`}><CheckCircle2 size={14} /> Complete</button>}
          </>}
          <button onClick={() => window.print()} className={`${btn} border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300`}><Printer size={14} /> Print</button>
        </div>
      </div>

      <div className="text-xs text-gray-500 space-x-4">
        <span>Started {new Date(audit.createdAt).toLocaleString()} by {audit.createdBy?.name ?? '—'}</span>
        {audit.completedAt && <span>Completed {new Date(audit.completedAt).toLocaleString()} by {audit.completedBy?.name ?? '—'}</span>}
        {audit.note && <span>Note: {audit.note}</span>}
      </div>

      {s && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[['Counted', `${s.countedItems} / ${s.totalItems}`], ['With variance', s.varianceItems], ['Net qty', signed(s.netVarianceQty)], ['Net value', money(s.netVarianceValue)]].map(([k, v]) => (
            <div key={k} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3">
              <p className="text-xs text-gray-500">{k}</p><p className="text-base font-semibold text-gray-900 dark:text-gray-100">{v}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {editable && <div className="w-full sm:w-80"><ProductSearch onSelect={onScan} placeholder="Scan or search to add +1 to count..." autoFocus /></div>}
        {(['all', 'uncounted', 'variance'] as Filter[]).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`px-2.5 py-1 text-xs rounded-full border ${filter === f ? 'bg-primary-600 text-white border-primary-600' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
            {f === 'all' ? 'All' : f === 'uncounted' ? 'Uncounted' : 'Variance only'}
          </button>
        ))}
        {dirty && <span className="text-xs text-amber-600">{Object.keys(edits).length} unsaved</span>}
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
              <th className="px-4 py-2">Product</th>
              <th className="px-4 py-2 text-right">System qty</th>
              <th className="px-4 py-2 text-right w-32">Counted</th>
              <th className="px-4 py-2 text-right">Variance</th>
              <th className="px-4 py-2 text-right">Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="text-center text-gray-400 py-8 text-sm">Nothing to show</td></tr>}
            {rows.map(r => (
              <tr key={r.productId} className="border-b border-gray-100 dark:border-gray-700">
                <td className="px-4 py-2 font-medium text-gray-900 dark:text-gray-100">{r.product?.name ?? `#${r.productId}`}</td>
                <td className="px-4 py-2 text-right text-gray-500">{r.systemQty}</td>
                <td className="px-4 py-2 text-right">
                  {editable ? (
                    <input type="number" min={0} step={1} aria-label={`Counted quantity for ${r.product?.name ?? r.productId}`}
                      value={r.productId in edits ? edits[r.productId] : (r.countedQty ?? '')}
                      onChange={e => setEdits(p => ({ ...p, [r.productId]: e.target.value }))}
                      className="w-24 px-2 py-1 text-sm text-right border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
                  ) : (r.current ?? '—')}
                </td>
                <td className={`px-4 py-2 text-right font-medium ${r.variance ? (r.variance < 0 ? 'text-red-600' : 'text-green-600') : 'text-gray-400'}`}>
                  {r.variance === null ? '—' : signed(r.variance)}
                </td>
                <td className="px-4 py-2 text-right text-gray-500">{r.variance ? money(r.variance * r.unitCost) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
