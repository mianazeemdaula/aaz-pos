import { useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, ArrowDownRight, RotateCcw } from 'lucide-react';
import {
  AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { reportService } from '../services/pos.service';
import type { DashboardStats, CashierDashboardStats } from '../types/pos';
import { useAuth } from '../contexts/AuthContext';

// Losses print as "−Rs 437.10", not "Rs -437.10".
const fmt = (n: number) =>
  `${n < 0 ? '−' : ''}Rs ${Math.abs(n).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtK = (n: number) =>
  n >= 1_000_000 ? `Rs ${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `Rs ${(n / 1_000).toFixed(1)}K` : `Rs ${n.toFixed(0)}`;
const plural = (n: number, word: string) => `${n.toLocaleString('en-PK')} ${word}${n === 1 ? '' : 's'}`;

const SERIES = [
  { key: 'Sales', color: '#2f5bea' },
  { key: 'Purchases', color: '#8494a7' },
  { key: 'Expenses', color: '#d13b33' },
] as const;

const panel = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800';
const panelTitle = 'text-[13px] font-semibold text-gray-900 dark:text-gray-100';

// ─── Headline figure ─────────────────────────────────────────────────────────
/** One cell of the headline strip. `invert` is for costs, where growth is the bad direction. */
function Figure({
  label, value, sub, change, changeLabel, invert = false, tone,
}: {
  label: string;
  value: string;
  sub?: string;
  change?: number | null;
  changeLabel?: string;
  invert?: boolean;
  tone?: 'loss';
}) {
  const good = change != null && (invert ? change <= 0 : change >= 0);
  return (
    <div className="px-4 py-3 min-w-0">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums leading-none ${
        tone === 'loss' ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-50'}`}>
        {value}
      </p>
      <div className="mt-2 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 min-h-4">
        {sub && <span className="truncate">{sub}</span>}
        {change != null && (
          <span className="inline-flex items-center gap-0.5 shrink-0">
            <span className={`inline-flex items-center font-medium tabular-nums ${good ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
              {change >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              {Math.abs(change)}%
            </span>
            <span>{changeLabel}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/** A small label/value pair in the secondary strip. */
function Stat({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="px-4 py-2 min-w-0">
      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{label}</p>
      <p className={`text-sm font-semibold tabular-nums ${warn ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-gray-100'}`}>{value}</p>
    </div>
  );
}

// ─── Chart tooltip ───────────────────────────────────────────────────────────
function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg px-3 py-2 text-xs">
      <p className="font-semibold text-gray-700 dark:text-gray-200 mb-1">{label}</p>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: p.color }} />
          <span className="text-gray-500">{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-gray-900 dark:text-gray-100">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

const dayLabel = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
};
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-PK', { month: 'short', year: '2-digit' });
};

/** Recent bills, one value per column. */
function RecentSalesTable({ sales }: { sales: { id: number; date: string; customer: string; total: number; due: number }[] }) {
  if (sales.length === 0) return <p className="text-xs text-gray-500 dark:text-gray-400 py-6">No sales yet.</p>;
  const th = 'px-2 py-1.5 font-medium';
  const td = 'px-2 py-1.5 whitespace-nowrap';
  return (
    <div className="overflow-x-auto -mx-2">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700 text-left text-xs text-gray-500 dark:text-gray-400">
            <th className={th}>Bill</th>
            <th className={th}>Date</th>
            <th className={th}>Customer</th>
            <th className={`${th} text-right`}>Total</th>
            <th className={`${th} text-right`}>Due</th>
          </tr>
        </thead>
        <tbody>
          {sales.map(s => (
            <tr key={s.id} className="border-b border-gray-100 dark:border-gray-700/60 last:border-0">
              <td className={`${td} tabular-nums text-gray-500 dark:text-gray-400`}>#{s.id}</td>
              <td className={`${td} text-gray-500 dark:text-gray-400`}>
                {new Date(s.date).toLocaleString('en-PK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </td>
              <td className="px-2 py-1.5 text-gray-900 dark:text-gray-100 max-w-[10rem] truncate">{s.customer}</td>
              <td className={`${td} text-right tabular-nums font-medium text-gray-900 dark:text-gray-100`}>{fmt(s.total)}</td>
              <td className={`${td} text-right tabular-nums ${s.due > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-400'}`}>
                {s.due > 0 ? fmt(s.due) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main ────────────────────────────────────────────────────────────────────
export function Dashboard() {
  const { user } = useAuth();
  return user?.role === 'CASHIER' ? <CashierDashboard /> : <BusinessDashboard />;
}

const Spinner = () => (
  <div className="flex items-center justify-center py-24">
    <div className="w-6 h-6 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
  </div>
);

// ─── Cashier: own sales only ─────────────────────────────────────────────────
function CashierDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<CashierDashboardStats | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    reportService.cashierDashboard().then(setStats).catch(e => setError(e.message));
  }, []);

  if (error) return (
    <div className="flex items-center gap-2 text-red-600 py-10 justify-center">
      <AlertCircle size={16} /> {error}
    </div>
  );
  if (!stats) return <Spinner />;

  const { today, thisMonth, collections, heldCount, daily, recentSales } = stats;
  const chartData = daily.map(d => ({ label: dayLabel(d.date), Sales: d.sales }));

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">My dashboard</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {user?.name ? `${user.name} · ` : ''}
            {new Date().toLocaleDateString('en-PK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        {heldCount > 0 && (
          <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-700 rounded-md font-medium">
            {plural(heldCount, 'held bill')}
          </div>
        )}
      </div>

      <section className={`${panel} grid grid-cols-2 lg:grid-cols-4 divide-x divide-gray-200 dark:divide-gray-700 [&>*:nth-child(3)]:max-lg:border-l-0 max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*:nth-child(n+3)]:border-gray-200 dark:max-lg:[&>*:nth-child(n+3)]:border-gray-700`}>
        <Figure label="My sales today" value={fmt(today.salesTotal)} sub={plural(today.salesCount, 'bill')}
          change={today.vsYesterday.salesGrowth} changeLabel="vs yesterday" />
        <Figure label="Collected today" value={fmt(today.collected)} sub="net of change given" />
        <Figure label="Returns today" value={fmt(today.returnsTotal)} sub={plural(today.returnsCount, 'return')} />
        <Figure label="My sales this month" value={fmt(thisMonth.salesTotal)}
          sub={`${plural(thisMonth.salesCount, 'bill')} · avg ${fmtK(thisMonth.avgBill)}`} />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <section className={`${panel} p-3 lg:col-span-2`}>
          <h2 className={`${panelTitle} mb-2`}>My sales, last 7 days</h2>
          <div className="text-gray-200 dark:text-gray-700">
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={chartData} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gMySales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2f5bea" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#2f5bea" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="currentColor" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8b95a1' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#8b95a1' }} axisLine={false} tickLine={false} width={52}
                  tickFormatter={v => (v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v)} />
                <Tooltip content={<ChartTip />} cursor={{ stroke: '#8b95a1', strokeDasharray: '3 3' }} />
                <Area type="monotone" dataKey="Sales" stroke="#2f5bea" strokeWidth={2} fill="url(#gMySales)" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className={`${panel} p-3`}>
          <h2 className={`${panelTitle} mb-2`}>Collected today by account</h2>
          {collections.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-6">No payments taken yet today.</p>
          ) : (
            <dl className="text-[13px]">
              {collections.map(c => (
                <div key={c.account} className="flex justify-between gap-3 py-1.5 border-b border-gray-100 dark:border-gray-700/60">
                  <dt className="text-gray-600 dark:text-gray-400">{c.account}</dt>
                  <dd className="tabular-nums text-gray-900 dark:text-gray-100">{fmt(c.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 pt-2 font-semibold text-gray-900 dark:text-gray-100">
                <dt>Total</dt><dd className="tabular-nums">{fmt(today.collected)}</dd>
              </div>
            </dl>
          )}
        </section>
      </div>

      <section className={`${panel} p-3`}>
        <h2 className={`${panelTitle} mb-1`}>My recent sales</h2>
        <RecentSalesTable sales={recentSales} />
      </section>
    </div>
  );
}

// ─── Admin / manager: whole business ─────────────────────────────────────────
function BusinessDashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chartView, setChartView] = useState<'daily' | 'monthly'>('daily');

  useEffect(() => {
    reportService.dashboard()
      .then(setStats)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner />;
  if (error) return (
    <div className="flex items-center gap-2 text-red-600 py-10 justify-center">
      <AlertCircle size={16} /> {error}
    </div>
  );
  if (!stats) return null;

  const { today, thisMonth, inventory, customers, suppliers, changes, charts, topProducts, recentSales, pendingReturns } = stats;
  const netProfit = thisMonth?.netProfit ?? 0;
  const grossProfit = thisMonth?.grossProfit ?? 0;
  const lowStock = inventory?.lowStockCount ?? 0;
  const outOfStock = inventory?.outOfStockCount ?? 0;

  const chartData = chartView === 'daily'
    ? (charts?.daily ?? []).map(d => ({ label: dayLabel(d.date), Sales: d.sales, Purchases: d.purchases, Expenses: d.expenses }))
    : (charts?.monthly ?? []).map(d => ({ label: monthLabel(d.month), Sales: d.sales, Purchases: d.purchases, Expenses: d.expenses }));

  const maxTopRevenue = Math.max(...(topProducts ?? []).map(p => p.totalRevenue), 1);

  const pnl: { label: string; value: number; tone?: string }[] = [
    { label: `Sales · ${plural(thisMonth?.salesCount ?? 0, 'bill')}`, value: thisMonth?.salesTotal ?? 0 },
    { label: 'Cost of goods sold', value: -(thisMonth?.cogs ?? 0) },
    { label: 'Gross profit', value: grossProfit, tone: 'font-medium' },
    { label: `Expenses · ${(thisMonth?.expensesCount ?? 0) === 1 ? '1 entry' : `${thisMonth?.expensesCount ?? 0} entries`}`, value: -(thisMonth?.expensesTotal ?? 0) },
  ];

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100">Dashboard</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {new Date().toLocaleDateString('en-PK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        {(pendingReturns ?? 0) > 0 && (
          <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-700 rounded-md font-medium">
            <RotateCcw size={12} /> {plural(pendingReturns ?? 0, 'pending return')}
          </div>
        )}
      </div>

      {/* Headline figures: one strip, not a mosaic of cards */}
      <section className={`${panel} grid grid-cols-2 lg:grid-cols-4 divide-x divide-gray-200 dark:divide-gray-700 [&>*:nth-child(3)]:max-lg:border-l-0 max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*:nth-child(n+3)]:border-gray-200 dark:max-lg:[&>*:nth-child(n+3)]:border-gray-700`}>
        <Figure label="Today's sales" value={fmt(today?.salesTotal ?? 0)}
          sub={plural(today?.salesCount ?? 0, 'bill')}
          change={today?.vsYesterday?.salesGrowth ?? null} changeLabel="vs yesterday" />
        <Figure label="Sales this month" value={fmt(thisMonth?.salesTotal ?? 0)}
          sub={plural(thisMonth?.salesCount ?? 0, 'bill')}
          change={changes?.salesGrowth ?? null} changeLabel="vs last month" />
        <Figure label="Purchases this month" value={fmt(thisMonth?.purchasesTotal ?? 0)}
          sub={plural(thisMonth?.purchasesCount ?? 0, 'purchase')}
          change={changes?.purchasesChange ?? null} changeLabel="vs last month" invert />
        <Figure label="Net profit this month" value={fmt(netProfit)}
          sub={`Gross ${fmt(grossProfit)}`} tone={netProfit < 0 ? 'loss' : undefined} />
      </section>

      {/* Secondary figures */}
      <section className={`${panel} grid grid-cols-3 md:grid-cols-6 divide-x divide-gray-200 dark:divide-gray-700`}>
        <Stat label="Products" value={(inventory?.totalProducts ?? 0).toLocaleString('en-PK')} />
        <Stat label="Stock value" value={fmtK(inventory?.totalInventoryValue ?? 0)} />
        <Stat label="Low stock" value={lowStock.toLocaleString('en-PK')} warn={lowStock > 0} />
        <Stat label="Out of stock" value={outOfStock.toLocaleString('en-PK')} warn={outOfStock > 0} />
        <Stat label="Customers" value={`${(customers?.total ?? 0).toLocaleString('en-PK')}${customers?.newThisMonth ? ` (+${customers.newThisMonth})` : ''}`} />
        <Stat label="Suppliers" value={(suppliers?.total ?? 0).toLocaleString('en-PK')} />
      </section>

      {/* Chart */}
      <section className={`${panel} p-3`}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-4">
            <h2 className={panelTitle}>Sales, purchases and expenses</h2>
            <div className="hidden sm:flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
              {SERIES.map(s => (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: s.color }} /> {s.key}
                </span>
              ))}
            </div>
          </div>
          <div className="inline-flex p-0.5 rounded-md bg-gray-100 dark:bg-gray-900" role="group" aria-label="Chart period">
            {(['daily', 'monthly'] as const).map(v => (
              <button key={v} type="button" onClick={() => setChartView(v)} aria-pressed={chartView === v}
                className={`px-2.5 py-0.5 text-xs rounded font-medium transition-colors ${chartView === v ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-[var(--shadow-sm)]' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'}`}>
                {v === 'daily' ? 'Last 7 days' : 'Last 12 months'}
              </button>
            ))}
          </div>
        </div>
        {/* Grid lines take their colour from the theme via currentColor. */}
        <div className="text-gray-200 dark:text-gray-700">
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2f5bea" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="#2f5bea" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="currentColor" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8b95a1' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#8b95a1' }} axisLine={false} tickLine={false} width={52}
                tickFormatter={v => (v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v)} />
              <Tooltip content={<ChartTip />} cursor={{ stroke: '#8b95a1', strokeDasharray: '3 3' }} />
              <Area type="monotone" dataKey="Sales" stroke="#2f5bea" strokeWidth={2} fill="url(#gSales)" dot={false} />
              <Area type="monotone" dataKey="Purchases" stroke="#8494a7" strokeWidth={1.5} fill="none" dot={false} />
              <Area type="monotone" dataKey="Expenses" stroke="#d13b33" strokeWidth={1.5} strokeDasharray="4 3" fill="none" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Profit and loss, this month */}
        <section className={`${panel} p-3`}>
          <h2 className={`${panelTitle} mb-2`}>Profit and loss this month</h2>
          <dl className="text-[13px]">
            {pnl.map(({ label, value, tone }) => (
              <div key={label} className="flex justify-between gap-3 py-1.5 border-b border-gray-100 dark:border-gray-700/60">
                <dt className={`text-gray-600 dark:text-gray-400 ${tone ?? ''}`}>{label}</dt>
                <dd className={`tabular-nums text-gray-900 dark:text-gray-100 ${tone ?? ''}`}>{fmt(value)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 pt-2">
              <dt className="font-semibold text-gray-900 dark:text-gray-100">Net profit</dt>
              <dd className={`tabular-nums font-semibold ${netProfit < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                {fmt(netProfit)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] text-gray-500 dark:text-gray-400">
            Sales are after {fmt(thisMonth?.discount ?? 0)} of discounts. Purchases ({fmt(thisMonth?.purchasesTotal ?? 0)}) are stock bought, so they are not counted here.
          </p>
        </section>

        {/* Top products */}
        <section className={`${panel} p-3`}>
          <h2 className={`${panelTitle} mb-2`}>Top products this month</h2>
          {(topProducts?.length ?? 0) === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-6">Nothing sold yet this month.</p>
          ) : (
            <ol className="space-y-2.5">
              {(topProducts ?? []).map((p, i) => (
                <li key={p.variantId}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="flex items-baseline gap-2 min-w-0">
                      <span className="w-4 text-right text-xs tabular-nums text-gray-400 shrink-0">{i + 1}</span>
                      <span className="truncate text-gray-900 dark:text-gray-100">{p.productName}</span>
                      {p.variantName && p.variantName.toLowerCase() !== 'unit' && (
                        <span className="text-xs text-gray-400 shrink-0">{p.variantName}</span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-medium text-gray-900 dark:text-gray-100">{fmtK(p.totalRevenue)}</span>
                      <span className="ml-1.5 text-xs text-gray-400">{plural(p.totalQty, 'unit')}</span>
                    </span>
                  </div>
                  <div className="ml-6 mt-1 h-1 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div className="h-full bg-primary-500" style={{ width: `${(p.totalRevenue / maxTopRevenue) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Recent sales */}
        <section className={`${panel} p-3`}>
          <h2 className={`${panelTitle} mb-1`}>Recent sales</h2>
          <RecentSalesTable sales={recentSales ?? []} />
        </section>
      </div>
    </div>
  );
}
