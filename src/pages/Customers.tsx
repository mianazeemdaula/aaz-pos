import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Plus, Pencil, Trash2, Loader2, Eye, Upload, Download } from 'lucide-react';
import { Pagination } from '../components/ui/Pagination';
import { useNavigate } from 'react-router-dom';
import { useListParams } from '../hooks/useListParams';
import { customerService, dataService } from '../services/pos.service';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatPhone, handleCNICInput, handlePhoneInput, formatCNIC } from '../utils/formatters';
import type { Customer } from '../types/pos';

const fmt = (n: number) => `Rs ${n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function Customers() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const { get, page, setPage, update: updateParams } = useListParams('/customers');
  const q = get('q');
  const sort = get('sort');
  const inactiveDays = get('inactiveDays');
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<{ mode: 'add' | 'edit'; item?: Customer } | null>(null);
  const [confirm, setConfirm] = useState<{ id: number } | null>(null);
  const [form, setForm] = useState<Partial<Customer> & { openingBalance?: number; openingBalanceType?: string }>({});
  const [saving, setSaving] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvImportResult, setCsvImportResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const PAGE_SIZE = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await customerService.list({ q, page, pageSize: PAGE_SIZE, sort: sort || undefined, inactiveDays: inactiveDays || undefined }); setItems(r.data); setTotal(r.pagination?.total ?? 0); }
    catch { setItems([]); } finally { setLoading(false); }
  }, [q, page, sort, inactiveDays]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      modal?.mode === 'edit' && modal.item ? await customerService.update(modal.item.id, form) : await customerService.create(form);
      setModal(null); load();
    } catch (e: unknown) { alert(e instanceof Error ? e.message : 'Error'); }
    finally { setSaving(false); }
  };

  const del = async () => {
    if (!confirm) return;
    try { await customerService.delete(confirm.id); load(); }
    catch (e: unknown) { alert(e instanceof Error ? e.message : 'Error'); }
    finally { setConfirm(null); }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvImporting(true);
    try {
      const result = await dataService.importCSV('customers', file);
      setCsvImportResult(result);
      load();
    } catch (err: unknown) { alert(err instanceof Error ? err.message : 'Import failed'); }
    finally { setCsvImporting(false); if (csvFileInputRef.current) csvFileInputRef.current.value = ''; }
  };

  const handleExport = async () => {
    setExporting(true);
    try { await dataService.exportCSV('customers'); }
    catch (err: unknown) { alert(err instanceof Error ? err.message : 'Export failed'); }
    finally { setExporting(false); }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const f = (key: keyof Customer | 'openingBalance' | 'openingBalanceType', val: unknown) => setForm(p => ({ ...p, [key]: val }));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">Customers</h1>
        <div className="flex items-center gap-2">
          <input ref={csvFileInputRef} type="file" accept=".csv" onChange={handleCsvImport} className="hidden" />
          <button onClick={handleExport} disabled={exporting}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm rounded-lg disabled:opacity-50">
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export
          </button>
          <button onClick={() => csvFileInputRef.current?.click()} disabled={csvImporting}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm rounded-lg disabled:opacity-50">
            {csvImporting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Import
          </button>
          <button onClick={() => { setForm({}); setModal({ mode: 'add' }); }} className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg"><Plus size={14} /> Add Customer</button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="p-3 border-b border-gray-200 dark:border-gray-700">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={e => updateParams({ q: e.target.value, page: 1 })} placeholder="Search by name, phone..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <select aria-label="Sort customers" value={sort} onChange={e => updateParams({ sort: e.target.value, page: 1 })}
              className="px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100">
              <option value="">Sort: Name</option>
              <option value="visits">Sort: Most visits</option>
              <option value="spend">Sort: Highest spend</option>
            </select>
            <select aria-label="Last visit filter" value={inactiveDays} onChange={e => updateParams({ inactiveDays: e.target.value, page: 1 })}
              className="px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100">
              <option value="">All customers</option>
              <option value="30">Not seen in 30+ days</option>
              <option value="60">Not seen in 60+ days</option>
              <option value="90">Not seen in 90+ days</option>
            </select>
          </div>
        </div>
        {loading ? <div className="flex justify-center py-10"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>
          : items.length === 0 ? <p className="text-center text-gray-400 py-10 text-sm">No customers found</p>
            : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
                      <th className="px-4 py-2">Name</th>
                      <th className="px-4 py-2">Phone</th>
                      <th className="px-4 py-2">Email</th>
                      <th className="px-4 py-2">CNIC</th>
                      <th className="px-4 py-2">NTN</th>
                      <th className="px-4 py-2">City</th>
                      <th className="px-4 py-2">Address</th>
                      <th className="px-4 py-2 text-right">Credit Limit</th>
                      <th className="px-4 py-2 text-right">Visits</th>
                      <th className="px-4 py-2 text-right">Spend</th>
                      <th className="px-4 py-2">Last Visit</th>
                      <th className="px-4 py-2 text-right">Balance</th>
                      <th className="px-4 py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(item => (
                      <tr key={item.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                        <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-gray-100">{item.name}</td>
                        <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">{formatPhone(item.phone)}</td>
                        <td className="px-4 py-2.5 text-gray-500">{item.email ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500 font-mono text-xs whitespace-nowrap">{formatCNIC(item.cnic)}</td>
                        <td className="px-4 py-2.5 text-gray-500">{item.ntn ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500">{item.city ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500 max-w-xs truncate">{item.address ?? '—'}</td>
                        <td className="px-4 py-2.5 text-right text-gray-500 whitespace-nowrap">
                          {item.creditLimit ? fmt(item.creditLimit) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-500">{item.visits ?? 0}</td>
                        <td className="px-4 py-2.5 text-right text-gray-500 whitespace-nowrap">{item.totalSpend ? fmt(item.totalSpend) : '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap text-xs">{item.lastVisit ? new Date(item.lastVisit).toLocaleDateString() : '—'}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <span className={`text-xs font-medium ${item.balance > 0 ? 'text-red-600' : item.balance < 0 ? 'text-green-600' : 'text-gray-400'}`}>
                            {item.balance !== 0 ? fmt(Math.abs(item.balance)) : 'Clear'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex gap-1">
                            <button onClick={() => navigate(`/customers/${item.id}`)} className="p-1.5 rounded-md text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:bg-primary-500/10 transition-colors"><Eye size={14} /></button>
                            <button onClick={() => { setForm(item); setModal({ mode: 'edit', item }); }} className="p-1.5 rounded-md text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:bg-primary-500/10 transition-colors"><Pencil size={14} /></button>
                            <button onClick={() => setConfirm({ id: item.id })} className="p-1.5 rounded-md text-gray-500 hover:text-red-600 hover:bg-red-50 dark:text-gray-400 dark:hover:text-red-400 dark:hover:bg-red-500/10 transition-colors"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        {totalPages > 1 && (
          <Pagination currentPage={page} totalPages={totalPages} totalItems={total} itemsPerPage={PAGE_SIZE} onPageChange={setPage} />
        )}
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.mode === 'edit' ? 'Edit Customer' : 'Add Customer'} size="md">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Name *</label>
              <input value={form.name ?? ''} onChange={e => f('name', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Phone</label>
              <input value={form.phone ? handlePhoneInput(form.phone).display : ''} onChange={e => { const { raw } = handlePhoneInput(e.target.value); f('phone', raw); }} placeholder="03xx-xxxxxxx"
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Email</label>
              <input type="email" value={form.email ?? ''} onChange={e => f('email', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">NTN</label>
              <input value={form.ntn ?? ''} onChange={e => f('ntn', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">CNIC</label>
              <input value={form.cnic ? handleCNICInput(form.cnic).display : ''} onChange={e => { const { raw } = handleCNICInput(e.target.value); f('cnic', raw); }} placeholder="xxxxx-xxxxxxx-x"
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">City</label>
              <input value={form.city ?? ''} onChange={e => f('city', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Credit Limit</label>
              <input type="number" value={form.creditLimit ?? 0} min={0} onChange={e => f('creditLimit', Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            {modal?.mode === 'edit' ? (
              <>
                <div>
                  <label className="text-xs font-medium text-gray-400 dark:text-gray-500 block mb-1">Opening Balance <span className="text-xs text-gray-400 font-normal">(Locked)</span></label>
                  <input type="number" disabled value={form.openingBalance ?? 0}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700/60 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed select-none" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-400 dark:text-gray-500 block mb-1">Balance Type <span className="text-xs text-gray-400 font-normal">(Locked)</span></label>
                  <select disabled value={form.openingBalanceType ?? 'DEBIT'}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700/60 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed select-none">
                    <option value="DEBIT">Receivable (Debit)</option>
                    <option value="CREDIT">Payable (Credit)</option>
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Opening Balance</label>
                  <input type="number" value={form.openingBalance ?? 0} onChange={e => f('openingBalance', Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Balance Type</label>
                  <select value={form.openingBalanceType ?? 'DEBIT'} onChange={e => f('openingBalanceType', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500">
                    <option value="DEBIT">Receivable (Debit)</option>
                    <option value="CREDIT">Payable (Credit)</option>
                  </select>
                </div>
              </>
            )}
            <div className="col-span-2">
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Address</label>
              <textarea value={form.address ?? ''} onChange={e => f('address', e.target.value)} rows={2}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 resize-none outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setModal(null)} className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">Cancel</button>
            <button onClick={save} disabled={saving || !form.name} className="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5">
              {saving && <Loader2 size={13} className="animate-spin" />} Save
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!confirm} title="Delete Customer" message="Delete this customer? Their ledger history will be preserved." variant="danger" confirmLabel="Delete" onConfirm={del} onCancel={() => setConfirm(null)} />
      {csvImportResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full mx-4 p-4 space-y-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Import Results</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="font-medium text-gray-700 dark:text-gray-300">Imported</p><p className="text-2xl font-bold text-green-600">{csvImportResult.imported}</p></div>
              <div><p className="font-medium text-gray-700 dark:text-gray-300">Skipped</p><p className="text-2xl font-bold text-yellow-600">{csvImportResult.skipped}</p></div>
            </div>
            {csvImportResult.errors.length > 0 && (
              <div>
                <p className="text-sm font-medium text-red-600">Errors ({csvImportResult.errors.length})</p>
                <ul className="mt-1 max-h-32 overflow-y-auto text-xs text-red-500 space-y-0.5">
                  {csvImportResult.errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}
            <button onClick={() => setCsvImportResult(null)} className="w-full px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
