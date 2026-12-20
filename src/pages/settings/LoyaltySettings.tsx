import { useState, useEffect } from 'react';
import { Loader2, Gift, CheckCircle2, AlertCircle, Check, BarChart3 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { customerService, settingsService } from '../../services/pos.service';
import { ProductSearch } from '../../components/ui/ProductSearch';
import type { LoyaltySummary, ProductVariant } from '../../types/pos';
import { SettingsHeader } from './SettingsHeader';
import { AdminOnly } from './AdminOnly';
import {
  actionBarCls, btnPrimaryCls, BTN_ICON, cardCls, cardHeaderCls, cardTitleCls, checkboxCls, checkboxLabelCls,
  gridCls, HEAD_ICON, hintCls, inputCls, labelCls, pageCls, sectionNoteCls, statusPillCls,
} from './formStyles';

/** Mirrors LoyaltyRules in aaz-pos-backend/src/services/loyalty/loyalty.ts; the server re-validates it. */
export interface LoyaltyRules {
  enabled: boolean;
  mode: 'VISITS' | 'SPEND';
  every: number;
  rewardType: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'GIFT';
  rewardValue: number;
  maxDiscount: number | null;
  giftVariantId: number | null;
  /** Display only, so the form can name the gift without a lookup */
  giftName?: string;
  giftQty: number;
  minPurchase: number | null;
  validDays: number;
}

const DEFAULT_RULES: LoyaltyRules = {
  enabled: false, mode: 'VISITS', every: 5, rewardType: 'PERCENTAGE', rewardValue: 10,
  maxDiscount: null, giftVariantId: null, giftQty: 1, minPurchase: null, validDays: 30,
};

const optNum = (v: string) => (v === '' ? null : Number(v));
const money = (n: number) => `Rs ${n.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;

export function LoyaltySettings() {
  const { user } = useAuth();
  const [form, setForm] = useState<LoyaltyRules>(DEFAULT_RULES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [summary, setSummary] = useState<LoyaltySummary | null>(null);

  useEffect(() => {
    settingsService.get()
      .then(s => setForm({ ...DEFAULT_RULES, ...(s.loyalty as Partial<LoyaltyRules> | undefined) }))
      .catch(() => { })
      .finally(() => setLoading(false));
    customerService.loyaltySummary().then(setSummary).catch(() => setSummary(null));
  }, []);

  if (user?.role !== 'ADMIN') return <AdminOnly />;

  const set = <K extends keyof LoyaltyRules>(k: K, v: LoyaltyRules[K]) => setForm(f => ({ ...f, [k]: v }));
  const gift = form.rewardType === 'GIFT';
  const invalid = form.every <= 0 || form.validDays < 1 || (gift ? !form.giftVariantId : form.rewardValue <= 0);

  const save = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      // Only the server reads these, so skip the global settings reload: it remounts the page and drops this message.
      await settingsService.update({ loyalty: form });
      setStatusMsg({ ok: true, text: 'Loyalty settings saved.' });
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={pageCls}>
      <SettingsHeader />

      <div className={cardCls}>
        <div className={cardHeaderCls}>
          <h2 className={cardTitleCls}><Gift className="text-primary-600" size={HEAD_ICON} /> Repeat-Customer Rewards</h2>
          <p className={sectionNoteCls}>
            When a customer reaches a milestone, a one-use coupon locked to them is created. It applies by itself at the till the next time they are selected, and is printed on the receipt.
          </p>
        </div>

        {loading ? <Loader2 size={16} className="animate-spin text-primary-600" /> : (
          <>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.enabled} onChange={e => set('enabled', e.target.checked)} className={checkboxCls} />
              <span className={checkboxLabelCls}>Enable loyalty rewards</span>
            </label>

            <div className={gridCls}>
              <div>
                <label htmlFor="loyMode" className={labelCls}>Reward customers</label>
                <select id="loyMode" value={form.mode} onChange={e => set('mode', e.target.value as LoyaltyRules['mode'])} className={inputCls}>
                  <option value="VISITS">Every N visits</option>
                  <option value="SPEND">Every Rs. N spent</option>
                </select>
              </div>
              <div>
                <label htmlFor="loyEvery" className={labelCls}>{form.mode === 'VISITS' ? 'Visits (bills)' : 'Amount (Rs.)'}</label>
                <input id="loyEvery" type="number" min={1} value={form.every} onChange={e => set('every', Number(e.target.value))} className={inputCls} />
                <p className={hintCls}>{form.mode === 'VISITS' ? 'Every bill with a customer counts' : 'Net of returns'}</p>
              </div>
              <div>
                <label htmlFor="loyType" className={labelCls}>Reward</label>
                <select id="loyType" value={form.rewardType} onChange={e => set('rewardType', e.target.value as LoyaltyRules['rewardType'])} className={inputCls}>
                  <option value="PERCENTAGE">% off the bill</option>
                  <option value="FIXED_AMOUNT">Rs. off the bill</option>
                  <option value="GIFT">Free gift item</option>
                </select>
              </div>
              {gift ? (
                <div>
                  <label htmlFor="loyGiftQty" className={labelCls}>Gift quantity</label>
                  <input id="loyGiftQty" type="number" min={1} value={form.giftQty} onChange={e => set('giftQty', Math.max(1, Math.floor(Number(e.target.value) || 1)))} className={inputCls} />
                </div>
              ) : (
                <div>
                  <label htmlFor="loyValue" className={labelCls}>{form.rewardType === 'PERCENTAGE' ? 'Percent off' : 'Rs. off'}</label>
                  <input id="loyValue" type="number" min={0} max={form.rewardType === 'PERCENTAGE' ? 100 : undefined} value={form.rewardValue} onChange={e => set('rewardValue', Number(e.target.value))} className={inputCls} />
                </div>
              )}
              {form.rewardType === 'PERCENTAGE' && (
                <div>
                  <label htmlFor="loyMax" className={labelCls}>Max discount (Rs.)</label>
                  <input id="loyMax" type="number" min={0} value={form.maxDiscount ?? ''} placeholder="No cap" onChange={e => set('maxDiscount', optNum(e.target.value))} className={inputCls} />
                </div>
              )}
              <div>
                <label htmlFor="loyMin" className={labelCls}>Min bill to use it (Rs.)</label>
                <input id="loyMin" type="number" min={0} value={form.minPurchase ?? ''} placeholder="Any bill" onChange={e => set('minPurchase', optNum(e.target.value))} className={inputCls} />
              </div>
              <div>
                <label htmlFor="loyDays" className={labelCls}>Valid for (days)</label>
                <input id="loyDays" type="number" min={1} value={form.validDays} onChange={e => set('validDays', Math.max(1, Math.floor(Number(e.target.value) || 1)))} className={inputCls} />
              </div>
            </div>

            {gift && (
              <div className="max-w-md">
                <label className={labelCls}>Gift item</label>
                <ProductSearch onSelect={(v: ProductVariant) => setForm(f => ({ ...f, giftVariantId: v.id, giftName: v.product?.name ?? v.name }))} placeholder="Search the gift item..." />
                <p className={hintCls}>{form.giftVariantId ? `Selected: ${form.giftName ?? `item #${form.giftVariantId}`}` : 'Pick the item given free'}</p>
              </div>
            )}

            <div className={actionBarCls}>
              <div>
                {statusMsg && (
                  <span className={statusPillCls(statusMsg.ok)}>
                    {statusMsg.ok ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />} {statusMsg.text}
                  </span>
                )}
                {invalid && form.enabled && <span className={hintCls}>Fill in the reward before enabling.</span>}
              </div>
              <button onClick={save} disabled={saving || (invalid && form.enabled)} className={btnPrimaryCls}>
                {saving ? <Loader2 size={BTN_ICON} className="animate-spin" /> : <Check size={BTN_ICON} />} Save
              </button>
            </div>
          </>
        )}
      </div>

      {summary && (
        <div className={cardCls}>
          <div className={cardHeaderCls}>
            <h2 className={cardTitleCls}><BarChart3 className="text-primary-600" size={HEAD_ICON} /> Last 30 Days</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
            {[
              ['Rewards issued', String(summary.rewardsIssued)],
              ['Rewards used', String(summary.rewardsUsed)],
              ['Discount given', money(summary.discountGiven)],
              ['Repeat customers', String(summary.repeatCustomers)],
              ['Sales from repeat customers', `${Math.round(summary.repeatShare * 100)}% (${money(summary.repeatSales)})`],
            ].map(([k, v]) => (
              <div key={k}><p className="text-gray-500 dark:text-gray-400">{k}</p><p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{v}</p></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
