import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Trash2, Loader2, ArrowRightLeft, FileText, Landmark } from 'lucide-react';
import { accountService } from '../services/pos.service';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Pagination } from '../components/ui/Pagination';
import type { Account, CapitalEntry, CapitalType } from '../types/pos';
import { parseError } from '../components/sale/types';

const PAGE_SIZE = 20;

interface AccountTransferRecord {
  id: number;
  fromAccountId: number;
  toAccountId: number;
  amount: number;
  note?: string;
  createdAt: string;
  fromAccount?: { id: number; name: string; code: string };
  toAccount?: { id: number; name: string; code: string };
}

const fmt = (n: number) => `Rs ${n.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function Accounts() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Account[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [modal, setModal] = useState<{ mode: 'add' | 'edit'; item?: Account } | null>(null);
  const [confirm, setConfirm] = useState<{ id: number } | null>(null);
  const [form, setForm] = useState<Partial<Account>>({ type: 'ASSET' });
  const [saving, setSaving] = useState(false);

  // Transfer state
  const [transferModal, setTransferModal] = useState(false);
  const [transferForm, setTransferForm] = useState({ fromAccountId: 0, toAccountId: 0, amount: 0, note: '' });
  const [transferSaving, setTransferSaving] = useState(false);

  // Transfers history state
  const [transfers, setTransfers] = useState<AccountTransferRecord[]>([]);
  const [transfersLoading, setTransfersLoading] = useState(false);
  const [transferPage, setTransferPage] = useState(1);
  const [transferTotal, setTransferTotal] = useState(0);

  // Owner's capital
  const today = () => new Date().toLocaleDateString('en-CA');
  const emptyCapital = { accountId: 0, type: 'INVESTMENT' as CapitalType, amount: '', date: today(), note: '' };
  const [capitalModal, setCapitalModal] = useState(false);
  const [capitalForm, setCapitalForm] = useState(emptyCapital);
  const [capitalSaving, setCapitalSaving] = useState(false);
  const [capitalError, setCapitalError] = useState('');
  const [capital, setCapital] = useState<CapitalEntry[]>([]);
  const [capitalTotals, setCapitalTotals] = useState({ invested: 0, withdrawn: 0, net: 0 });
  const [capitalPage, setCapitalPage] = useState(1);
  const [capitalTotal, setCapitalTotal] = useState(0);
  const [capitalLoading, setCapitalLoading] = useState(false);
  const [capitalConfirm, setCapitalConfirm] = useState<CapitalEntry | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await accountService.list({ page, pageSize: PAGE_SIZE });
      setItems(r.data);
      setTotal(r.pagination?.total ?? 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [page]);

  const loadTransfers = useCallback(async () => {
    setTransfersLoading(true);
    try {
      const r = await accountService.listTransfers({ page: transferPage, pageSize: 10 });
      setTransfers(r.data ?? []);
      setTransferTotal(r.pagination?.total ?? 0);
    } catch {
      setTransfers([]);
    } finally {
      setTransfersLoading(false);
    }
  }, [transferPage]);

  const loadCapital = useCallback(async () => {
    setCapitalLoading(true);
    try {
      const r = await accountService.listCapital({ page: capitalPage, pageSize: 10 });
      setCapital(r.data ?? []);
      setCapitalTotal(r.pagination?.total ?? 0);
      setCapitalTotals(r.totals ?? { invested: 0, withdrawn: 0, net: 0 });
    } catch {
      setCapital([]);
    } finally {
      setCapitalLoading(false);
    }
  }, [capitalPage]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadTransfers(); }, [loadTransfers]);
  useEffect(() => { loadCapital(); }, [loadCapital]);

  // Capital only goes into cash / bank accounts.
  const cashAccounts = items.filter(a => a.active && a.type === 'ASSET');

  const openCapital = (type: CapitalType = 'INVESTMENT') => {
    setCapitalForm({ ...emptyCapital, type, accountId: cashAccounts[0]?.id ?? 0 });
    setCapitalError('');
    setCapitalModal(true);
  };

  const saveCapital = async () => {
    const amount = Number(capitalForm.amount);
    if (!capitalForm.accountId) return setCapitalError('Choose the cash or bank account.');
    if (!(amount > 0)) return setCapitalError('Enter an amount greater than 0.');
    setCapitalSaving(true);
    setCapitalError('');
    try {
      await accountService.addCapital({
        accountId: Number(capitalForm.accountId),
        type: capitalForm.type,
        amount,
        date: capitalForm.date || undefined,
        note: capitalForm.note.trim() || undefined,
      });
      setCapitalModal(false);
      setNotice(capitalForm.type === 'WITHDRAWAL' ? `Withdrawal of ${fmt(amount)} recorded` : `Capital of ${fmt(amount)} added`);
      setTimeout(() => setNotice(''), 4000);
      load();
      loadCapital();
    } catch (e: unknown) {
      setCapitalError(parseError(e, 'Could not record capital'));
    } finally {
      setCapitalSaving(false);
    }
  };

  const removeCapital = async () => {
    if (!capitalConfirm) return;
    try {
      await accountService.deleteCapital(capitalConfirm.id);
      setNotice('Capital entry removed');
      setTimeout(() => setNotice(''), 4000);
      load();
      loadCapital();
    } catch (e: unknown) {
      setNotice(parseError(e, 'Could not remove the entry'));
      setTimeout(() => setNotice(''), 6000);
    } finally {
      setCapitalConfirm(null);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      modal?.mode === 'edit' && modal.item ? await accountService.update(modal.item.id, form) : await accountService.create(form);
      setModal(null);
      load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!confirm) return;
    try {
      await accountService.delete(confirm.id);
      load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Error');
    } finally {
      setConfirm(null);
    }
  };

  const cashTotal = items.filter(a => a.type === 'ASSET' && a.name.toLowerCase().includes('cash')).reduce((s, a) => s + (a.balance ?? 0), 0);
  const bankTotal = items.filter(a => a.type === 'ASSET' && !a.name.toLowerCase().includes('cash')).reduce((s, a) => s + (a.balance ?? 0), 0);
  const netAssetsTotal = items.filter(a => a.type === 'ASSET').reduce((s, a) => s + (a.balance ?? 0), 0);

  const openTransfer = () => {
    const activeAccs = items.filter(a => a.active);
    setTransferForm({
      fromAccountId: activeAccs[0]?.id ?? 0,
      toAccountId: activeAccs[1]?.id ?? 0,
      amount: 0,
      note: ''
    });
    setTransferModal(true);
  };

  const doTransfer = async () => {
    if (!transferForm.fromAccountId || !transferForm.toAccountId) { alert('Select both source and destination accounts'); return; }
    if (transferForm.fromAccountId === transferForm.toAccountId) { alert('Source and destination accounts must be different'); return; }
    if (!transferForm.amount || transferForm.amount <= 0) { alert('Enter a valid positive amount'); return; }
    setTransferSaving(true);
    try {
      await accountService.transfer({
        fromAccountId: Number(transferForm.fromAccountId),
        toAccountId: Number(transferForm.toAccountId),
        amount: Number(transferForm.amount),
        note: transferForm.note ? transferForm.note.trim() : undefined,
      });
      setTransferModal(false);
      load();
      loadTransfers();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Transfer failed');
    } finally {
      setTransferSaving(false);
    }
  };

  const fetchAutoAccountCode = async (accountType: string) => {
    try {
      const res: any = await accountService.getNextCode(accountType);
      const code = res?.code || res?.data?.code;
      if (code) {
        setForm(prev => ({ ...prev, code }));
      }
    } catch {
      // ignore
    }
  };

  const openAddModal = (type: Account['type'] = 'ASSET') => {
    setForm({ type, balance: 0, openingBalance: 0, code: '' });
    setModal({ mode: 'add' });
    fetchAutoAccountCode(type);
  };

  const handleTypeChange = (type: Account['type']) => {
    setForm(prev => ({ ...prev, type }));
    if (modal?.mode === 'add') {
      fetchAutoAccountCode(type);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">Accounts & Ledger</h1>
        <div className="flex gap-2">
          <button onClick={() => openCapital('INVESTMENT')} title="Record cash the owner puts into the business"
            className="flex items-center gap-1.5 px-3 py-1.5 border border-green-300 dark:border-green-700 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 text-sm rounded-lg">
            <Landmark size={14} /> Add Capital
          </button>
          <button onClick={openTransfer}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-primary-300 dark:border-primary-700 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 text-sm rounded-lg">
            <ArrowRightLeft size={14} /> Transfer
          </button>
          <button onClick={() => openAddModal('ASSET')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white text-sm rounded-lg">
            <Plus size={14} /> Add Account
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-xs text-gray-500 mb-1">Total Cash</p>
          <p className="text-xl font-bold text-green-600">{fmt(cashTotal)}</p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-xs text-gray-500 mb-1">Total Bank / Other</p>
          <p className="text-xl font-bold text-blue-600">{fmt(bankTotal)}</p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-xs text-gray-500 mb-1">Total Liquid Assets</p>
          <p className="text-xl font-bold text-primary-600">{fmt(netAssetsTotal)}</p>
        </div>
      </div>

      {/* Chart of Accounts */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900 dark:text-gray-100 text-sm">Chart of Accounts</h2>
        </div>
        {loading ? <div className="flex justify-center py-10"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>
          : items.length === 0 ? <p className="text-center text-gray-400 py-10 text-sm">No accounts yet</p>
            : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
                    <th className="px-4 py-2">Code</th>
                    <th className="px-4 py-2">Account Name</th>
                    <th className="px-4 py-2">Type</th>
                    <th className="px-4 py-2 text-right">Current Balance</th>
                    <th className="px-4 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(item => (
                    <tr key={item.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400 text-xs font-mono">{item.code}</td>
                      <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-gray-100">{item.name}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${item.type === 'ASSET' || item.type === 'INCOME' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'}`}>{item.type}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-gray-900 dark:text-gray-100">{fmt(item.balance ?? 0)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            title="View Account Statement / Ledger"
                            onClick={() => navigate('/reports/account-statement', { state: { accountId: item.id } })}
                            className="p-1.5 rounded-md text-gray-500 hover:text-green-600 hover:bg-green-50 dark:text-gray-400 dark:hover:text-green-400 dark:hover:bg-green-500/10 transition-colors flex items-center gap-1 text-xs"
                          >
                            <FileText size={14} /> Statement
                          </button>
                          <button
                            title="Edit Account"
                            onClick={() => { setForm(item); setModal({ mode: 'edit', item }); }}
                            className="p-1.5 rounded-md text-gray-500 hover:text-primary-600 hover:bg-primary-50 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:bg-primary-500/10 transition-colors"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            title="Delete Account"
                            onClick={() => setConfirm({ id: item.id })}
                            className="p-1.5 rounded-md text-gray-500 hover:text-red-600 hover:bg-red-50 dark:text-gray-400 dark:hover:text-red-400 dark:hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        {(() => { const totalPages = Math.ceil(total / PAGE_SIZE); return totalPages > 1 ? <Pagination currentPage={page} totalPages={totalPages} totalItems={total} itemsPerPage={PAGE_SIZE} onPageChange={setPage} /> : null; })()}
      </div>

      {notice && (
        <div role="status" className="px-3 py-2 rounded-lg text-sm bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900">{notice}</div>
      )}

      {/* Owner's Capital */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 text-sm">Owner's Capital</h2>
            <p className="text-xs text-gray-400">Cash the owner put into the business, or took out</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-gray-500">Invested <b className="text-green-600">{fmt(capitalTotals.invested)}</b></span>
            <span className="text-gray-500">Withdrawn <b className="text-red-600">{fmt(capitalTotals.withdrawn)}</b></span>
            <span className="text-gray-500">Net <b className="text-gray-900 dark:text-gray-100">{fmt(capitalTotals.net)}</b></span>
            <button onClick={() => openCapital('WITHDRAWAL')} className="text-xs font-medium text-red-600 hover:underline">Record withdrawal</button>
          </div>
        </div>
        {capitalLoading ? <div className="flex justify-center py-8"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>
          : capital.length === 0 ? <p className="text-center text-gray-400 py-8 text-sm">No capital recorded yet. Use “Add Capital” when the owner puts cash in.</p>
            : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
                    <th className="px-4 py-2">Date</th>
                    <th className="px-4 py-2">Type</th>
                    <th className="px-4 py-2">Account</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th className="px-4 py-2">Note</th>
                    <th className="px-4 py-2 text-right"></th>
                  </tr>
                </thead>
                <tbody>
                  {capital.map(c => (
                    <tr key={c.id} className="border-b border-gray-100 dark:border-gray-700 text-xs">
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">{new Date(c.date).toLocaleString('en-PK', { dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-1.5 py-0.5 rounded-full ${c.type === 'WITHDRAWAL' ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}`}>
                          {c.type === 'WITHDRAWAL' ? 'Withdrawal' : 'Investment'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-gray-100">{c.account ? `${c.account.name} (${c.account.code})` : `Account #${c.accountId}`}</td>
                      <td className={`px-4 py-2.5 text-right font-bold ${c.type === 'WITHDRAWAL' ? 'text-red-600' : 'text-green-600'}`}>{c.type === 'WITHDRAWAL' ? '− ' : '+ '}{fmt(c.amount)}</td>
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400 italic">{c.note || '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button title="Remove this entry" aria-label={`Remove capital entry ${c.id}`} onClick={() => setCapitalConfirm(c)}
                          className="p-1.5 rounded-md text-gray-500 hover:text-red-600 hover:bg-red-50 dark:text-gray-400 dark:hover:text-red-400 dark:hover:bg-red-500/10">
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        {(() => { const totalPages = Math.ceil(capitalTotal / 10); return totalPages > 1 ? <Pagination currentPage={capitalPage} totalPages={totalPages} totalItems={capitalTotal} itemsPerPage={10} onPageChange={setCapitalPage} /> : null; })()}
      </div>

      {/* Account Transfers History */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 text-sm">Account Transfers History</h2>
            <p className="text-xs text-gray-400">All inter-account fund transfers and ledger logs</p>
          </div>
        </div>
        {transfersLoading ? <div className="flex justify-center py-8"><Loader2 size={20} className="text-primary-600 animate-spin" /></div>
          : transfers.length === 0 ? <p className="text-center text-gray-400 py-8 text-sm">No transfer records found</p>
            : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500">
                    <th className="px-4 py-2">Date & Time</th>
                    <th className="px-4 py-2">From Account</th>
                    <th className="px-4 py-2">To Account</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th className="px-4 py-2">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {transfers.map(tr => (
                    <tr key={tr.id} className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 text-xs">
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400">
                        {new Date(tr.createdAt).toLocaleString('en-PK', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-red-600 dark:text-red-400">
                        {tr.fromAccount ? `${tr.fromAccount.name} (${tr.fromAccount.code})` : `Account #${tr.fromAccountId}`}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-green-600 dark:text-green-400">
                        {tr.toAccount ? `${tr.toAccount.name} (${tr.toAccount.code})` : `Account #${tr.toAccountId}`}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-gray-900 dark:text-gray-100">
                        {fmt(tr.amount)}
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 dark:text-gray-400 italic">
                        {tr.note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        {(() => { const totalPages = Math.ceil(transferTotal / 10); return totalPages > 1 ? <Pagination currentPage={transferPage} totalPages={totalPages} totalItems={transferTotal} itemsPerPage={10} onPageChange={setTransferPage} /> : null; })()}
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.mode === 'edit' ? 'Edit Account' : 'Add Account'} size="sm">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">
                Account Code <span className="text-gray-400 text-[10px] font-normal">(Auto)</span>
              </label>
              <input
                value={form.code ?? ''}
                readOnly
                placeholder="Auto-generating..."
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-mono cursor-not-allowed outline-none select-none"
              />
            </div>
            <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Type *</label>
              <select value={form.type ?? 'ASSET'} onChange={e => handleTypeChange(e.target.value as Account['type'])}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none">
                <option value="ASSET">Asset</option><option value="LIABILITY">Liability</option><option value="EQUITY">Equity</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option>
              </select>
            </div>
          </div>
          <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Account Name *</label>
            <input value={form.name ?? ''} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Petty Cash, Office Supplies"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" /></div>
          {modal?.mode === 'add' && (
            <div><label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Opening Balance</label>
              <input type="number" value={form.openingBalance ?? form.balance ?? 0} min={0} onChange={e => setForm(p => ({ ...p, openingBalance: Number(e.target.value), balance: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" /></div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setModal(null)} className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">Cancel</button>
            <button onClick={save} disabled={saving || !form.name} className="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5">
              {saving && <Loader2 size={13} className="animate-spin" />} Save
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!confirm} title="Delete Account" message="Delete this account? All transactions linked to it may be affected." variant="danger" confirmLabel="Delete" onConfirm={del} onCancel={() => setConfirm(null)} />

      {/* Capital Modal */}
      <Modal open={capitalModal} onClose={() => setCapitalModal(false)} title={capitalForm.type === 'WITHDRAWAL' ? "Owner's Withdrawal" : 'Add Capital'} size="sm">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-700/60" role="radiogroup" aria-label="Capital type">
            {(['INVESTMENT', 'WITHDRAWAL'] as CapitalType[]).map(t => (
              <button key={t} type="button" role="radio" aria-checked={capitalForm.type === t}
                onClick={() => setCapitalForm(p => ({ ...p, type: t }))}
                className={`py-1.5 text-sm rounded-md ${capitalForm.type === t ? 'bg-white dark:bg-gray-800 shadow-sm font-medium text-gray-900 dark:text-gray-100' : 'text-gray-500'}`}>
                {t === 'INVESTMENT' ? 'Put cash in' : 'Take cash out'}
              </button>
            ))}
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">{capitalForm.type === 'WITHDRAWAL' ? 'From account *' : 'Into account *'}</label>
            <select value={capitalForm.accountId} onChange={e => setCapitalForm(p => ({ ...p, accountId: Number(e.target.value) }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500">
              <option value={0} disabled>Select cash or bank account...</option>
              {cashAccounts.map(a => <option key={a.id} value={a.id}>{a.name} ({fmt(a.balance ?? 0)})</option>)}
            </select>
            {cashAccounts.length === 0 && <p className="mt-1 text-xs text-amber-600">No active ASSET (cash/bank) accounts.</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Amount *</label>
              <input type="number" value={capitalForm.amount} min={0} step="0.01" placeholder="0.00"
                onChange={e => setCapitalForm(p => ({ ...p, amount: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Date</label>
              <input type="date" value={capitalForm.date} max={today()} onChange={e => setCapitalForm(p => ({ ...p, date: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Note</label>
            <input value={capitalForm.note} onChange={e => setCapitalForm(p => ({ ...p, note: e.target.value }))} placeholder="e.g. Owner investment for new stock"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          {capitalError && <p role="alert" className="text-sm text-red-600">{capitalError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setCapitalModal(false)} className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">Cancel</button>
            <button onClick={saveCapital} disabled={capitalSaving}
              className={`px-3 py-1.5 text-sm disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 ${capitalForm.type === 'WITHDRAWAL' ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}>
              {capitalSaving && <Loader2 size={13} className="animate-spin" />} {capitalForm.type === 'WITHDRAWAL' ? 'Record withdrawal' : 'Add capital'}
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!capitalConfirm} title="Remove capital entry"
        message={capitalConfirm ? `Remove this ${capitalConfirm.type === 'WITHDRAWAL' ? 'withdrawal' : 'investment'} of ${fmt(capitalConfirm.amount)}? The account balance will change back.` : ''}
        variant="danger" confirmLabel="Remove" onConfirm={removeCapital} onCancel={() => setCapitalConfirm(null)} />

      {/* Transfer Modal */}
      <Modal open={transferModal} onClose={() => setTransferModal(false)} title="Transfer Between Accounts" size="sm">
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">From Account *</label>
            <select value={transferForm.fromAccountId} onChange={e => setTransferForm(p => ({ ...p, fromAccountId: Number(e.target.value) }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500">
              <option value={0} disabled>Select source...</option>
              {items.filter(a => a.active).map(a => <option key={a.id} value={a.id}>{a.name} ({fmt(a.balance ?? 0)})</option>)}
            </select>
          </div>
          <div className="flex justify-center"><ArrowRightLeft size={16} className="text-gray-400 rotate-90" /></div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">To Account *</label>
            <select value={transferForm.toAccountId} onChange={e => setTransferForm(p => ({ ...p, toAccountId: Number(e.target.value) }))}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500">
              <option value={0} disabled>Select destination...</option>
              {items.filter(a => a.active && a.id !== transferForm.fromAccountId).map(a => <option key={a.id} value={a.id}>{a.name} ({fmt(a.balance ?? 0)})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Amount *</label>
            <input type="number" value={transferForm.amount || ''} min={1} step="0.01" onChange={e => setTransferForm(p => ({ ...p, amount: Number(e.target.value) }))}
              placeholder="0.00"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-600 dark:text-gray-400 block mb-1">Note</label>
            <input value={transferForm.note} onChange={e => setTransferForm(p => ({ ...p, note: e.target.value }))} placeholder="Optional"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-primary-500" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setTransferModal(false)} className="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700">Cancel</button>
            <button onClick={doTransfer} disabled={transferSaving || !transferForm.fromAccountId || !transferForm.toAccountId || !transferForm.amount}
              className="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5">
              {transferSaving && <Loader2 size={13} className="animate-spin" />} <ArrowRightLeft size={13} /> Transfer
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
