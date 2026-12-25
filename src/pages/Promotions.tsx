import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, Pencil, Trash2, Loader2, Search, Boxes, RefreshCw } from 'lucide-react';
import { promotionService } from '../services/pos.service';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Toast, type ToastMessage } from '../components/ui/Toast';
import { fieldCls } from '../components/ui/formClasses';
import type { Promotion } from '../types/pos';
import { describeScope, describeDiscount, describeCondition, formatDay, promotionStatus, STATUS_STYLE, type PromotionStatus } from '../utils/promotionDisplay';

type StatusFilter = 'ALL' | PromotionStatus;
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'RUNNING', label: 'Running' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'INACTIVE', label: 'Inactive' },
];

const iconBtn = 'p-1.5 rounded-md text-gray-500 dark:text-gray-400 transition-colors';

export function Promotions() {
  const navigate = useNavigate();
  const location = useLocation();
  const [items, setItems] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [confirm, setConfirm] = useState<Promotion | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(
    (location.state as { toast?: ToastMessage } | null)?.toast ?? null
  );

  const showToast = useCallback((t: ToastMessage) => {
    setToast(t);
    setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      window.history.replaceState({}, '');
      return () => clearTimeout(timer);
    }
    // Only for the toast handed over by the editor on first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // A shop runs a handful of promotions; load them all and filter here.
      const r = await promotionService.list({ page: 1, pageSize: 500 });
      setItems(r.data ?? []);
    } catch {
      setItems([]);
      showToast({ type: 'error', msg: 'Could not load promotions' });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { ALL: items.length, RUNNING: 0, SCHEDULED: 0, EXPIRED: 0, INACTIVE: 0 };
    for (const p of items) c[promotionStatus(p).status]++;
    return c;
  }, [items]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const order: Record<PromotionStatus, number> = { RUNNING: 0, SCHEDULED: 1, INACTIVE: 2, EXPIRED: 3 };
    return items
      .filter(p => filter === 'ALL' || promotionStatus(p).status === filter)
      .filter(p => !q || p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q))
      .sort((a, b) => {
        const sa = promotionStatus(a).status, sb = promotionStatus(b).status;
        return order[sa] - order[sb] || (a.endDate < b.endDate ? -1 : 1);
      });
  }, [items, filter, search]);

  const del = async () => {
    if (!confirm) return;
    try {
      await promotionService.delete(confirm.id);
      showToast({ type: 'success', msg: `Deleted "${confirm.name}"` });
      load();
    } catch (e: unknown) {
      showToast({ type: 'error', msg: e instanceof Error ? e.message : 'Could not delete the promotion' });
    } finally {
      setConfirm(null);
    }
  };

  return (
    <div className="form-desk flex flex-col gap-3 h-full">
      {/* Title bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-base font-semibold text-gray-900 dark:text-gray-100">Promotions</h1>
          <span className="text-xs text-gray-400 tabular-nums">{counts.RUNNING} running · {items.length} total</span>
        </div>
        <button onClick={() => navigate('/promotions/new')}
          className="h-8 inline-flex items-center gap-1.5 px-3 text-[13px] font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-md">
          <Plus size={14} /> New promotion
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden flex flex-col min-h-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="relative w-64 max-w-full">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search promotions"
              className={`${fieldCls} !pl-8`} />
          </div>
          <div className="inline-flex p-0.5 rounded-md bg-gray-100 dark:bg-gray-900/60" role="tablist">
            {FILTERS.map(f => (
              <button key={f.value} role="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)}
                className={`h-7 px-2.5 text-xs rounded font-medium transition-colors inline-flex items-center gap-1.5 ${filter === f.value
                  ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-[var(--shadow-sm)]'
                  : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'}`}>
                {f.label}
                <span className="text-[10px] tabular-nums text-gray-400">{counts[f.value]}</span>
              </button>
            ))}
          </div>
          <button onClick={load} title="Refresh" className={`${iconBtn} ml-auto hover:bg-gray-100 dark:hover:bg-gray-700`}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Grid */}
        <div className="overflow-auto">
          {loading && items.length === 0 ? (
            <div className="flex justify-center py-16"><Loader2 size={18} className="text-primary-600 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {items.length === 0 ? 'No promotions yet' : 'No promotions match'}
              </p>
              {items.length === 0 && (
                <button onClick={() => navigate('/promotions/new')} className="mt-2 text-[13px] font-medium text-primary-600 hover:text-primary-700">
                  Create the first one
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left">
                  <th>Promotion</th>
                  <th className="text-right">Discount</th>
                  <th>Applies to</th>
                  <th>Condition</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th className="w-px" />
                </tr>
              </thead>
              <tbody>
                {rows.map(p => {
                  const st = promotionStatus(p);
                  const selected = selectedId === p.id;
                  return (
                    <tr key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      onDoubleClick={() => navigate(`/promotions/${p.id}/edit`)}
                      className={`cursor-default select-none ${selected ? '[&>td]:!bg-primary-50/70 dark:[&>td]:!bg-primary-500/10' : ''}`}>
                      <td className="max-w-[280px] truncate font-medium text-gray-900 dark:text-gray-100" title={p.description || undefined}>
                        {p.name}
                      </td>
                      <td className="text-right tabular-nums font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                        {describeDiscount(p)}
                      </td>
                      <td className="text-gray-600 dark:text-gray-300 whitespace-nowrap">{describeScope(p)}</td>
                      <td className="text-gray-600 dark:text-gray-300 whitespace-nowrap">{describeCondition(p)}</td>
                      <td className="tabular-nums text-gray-700 dark:text-gray-300">
                        {formatDay(p.startDate)} – {formatDay(p.endDate)}
                      </td>
                      <td>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_STYLE[st.status].text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_STYLE[st.status].dot}`} />
                          {STATUS_STYLE[st.status].label}
                          <span className="font-normal text-gray-400">· {st.hint.toLowerCase()}</span>
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-0.5">
                          <button onClick={e => { e.stopPropagation(); navigate(`/promotions/${p.id}/items`); }} title="Products"
                            className={`${iconBtn} hover:text-primary-600 hover:bg-primary-50 dark:hover:text-primary-400 dark:hover:bg-primary-500/10`}>
                            <Boxes size={14} />
                          </button>
                          <button onClick={e => { e.stopPropagation(); navigate(`/promotions/${p.id}/edit`); }} title="Edit"
                            className={`${iconBtn} hover:text-primary-600 hover:bg-primary-50 dark:hover:text-primary-400 dark:hover:bg-primary-500/10`}>
                            <Pencil size={14} />
                          </button>
                          <button onClick={e => { e.stopPropagation(); setConfirm(p); }} title="Delete"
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

        {rows.length > 0 && (
          <div className="px-3 py-1.5 border-t border-gray-200 dark:border-gray-700 text-[11px] text-gray-400 tabular-nums">
            {rows.length} of {items.length} · double-click a row to edit
          </div>
        )}
      </div>

      <ConfirmDialog open={!!confirm} title="Delete promotion"
        message={confirm ? `Delete "${confirm.name}"? Past sales keep their discounts; the promotion stops applying at the till.` : ''}
        variant="danger" confirmLabel="Delete" onConfirm={del} onCancel={() => setConfirm(null)} />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
