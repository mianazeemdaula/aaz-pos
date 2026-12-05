import type { Promotion } from '../types/pos';

/**
 * How a promotion reads on screen — shared by the list and the editor so both
 * say the same thing. The rules themselves live in utils/promotions.ts (till)
 * and the API's services/sales/promotions.ts.
 */

type PromotionLike = Pick<Promotion, 'discountType' | 'discountValue' | 'conditionType' | 'minPurchaseAmount' | 'active' | 'startDate' | 'endDate'> & {
  promotionItems?: { variantId: number }[];
};

const money = (n: number) => `Rs ${Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;

/** "2026-11-09T00:00:00.000Z" or "2026-11-09" → "2026-11-09" (dates are whole days). */
export const dayOf = (d: string | undefined | null): string => (d ? String(d).slice(0, 10) : '');

/** The shop's calendar day, "YYYY-MM-DD". */
export const todayDay = (): string => new Date().toLocaleDateString('en-CA');

export function formatDay(d: string | undefined | null): string {
  const day = dayOf(d);
  if (!day) return '—';
  const [y, m, dd] = day.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}

const daysBetween = (a: string, b: string) => {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
};

const inDays = (n: number, future: boolean) =>
  n === 0 ? 'today' : n === 1 ? (future ? 'tomorrow' : 'yesterday') : future ? `in ${n} days` : `${n} days ago`;

export type PromotionStatus = 'RUNNING' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

export function promotionStatus(p: Pick<PromotionLike, 'startDate' | 'endDate' | 'active'>, today = todayDay()): { status: PromotionStatus; hint: string } {
  const start = dayOf(p.startDate);
  const end = dayOf(p.endDate);
  if (today < start) return { status: p.active ? 'SCHEDULED' : 'INACTIVE', hint: `Starts ${inDays(daysBetween(today, start), true)}` };
  if (today > end) return { status: 'EXPIRED', hint: `Ended ${inDays(daysBetween(end, today), false)}` };
  if (!p.active) return { status: 'INACTIVE', hint: 'Switched off' };
  return { status: 'RUNNING', hint: `Ends ${inDays(daysBetween(today, end), true)}` };
}

export const STATUS_STYLE: Record<PromotionStatus, { label: string; dot: string; text: string }> = {
  RUNNING: { label: 'Running', dot: 'bg-green-500', text: 'text-green-700 dark:text-green-400' },
  SCHEDULED: { label: 'Scheduled', dot: 'bg-primary-500', text: 'text-primary-700 dark:text-primary-400' },
  INACTIVE: { label: 'Inactive', dot: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-400' },
  EXPIRED: { label: 'Expired', dot: 'bg-gray-400', text: 'text-gray-500 dark:text-gray-400' },
};

const itemCount = (p: PromotionLike) => p.promotionItems?.length ?? 0;

/** A fixed amount with no products is taken off the bill once. */
export const isBillPromotion = (p: PromotionLike) => p.discountType === 'FIXED_AMOUNT' && itemCount(p) === 0;

export function describeDiscount(p: PromotionLike): string {
  if (p.discountType === 'PERCENTAGE') return `${Number(p.discountValue)}%`;
  return isBillPromotion(p) ? `${money(p.discountValue)} off bill` : `${money(p.discountValue)} / unit`;
}

export function describeScope(p: PromotionLike): string {
  const n = itemCount(p);
  if (n > 0) return `${n} item${n === 1 ? '' : 's'}`;
  if (p.conditionType === 'PRODUCT_SPECIFIC') return 'No items chosen';
  return isBillPromotion(p) ? 'Whole bill' : 'All products';
}

export function describeCondition(p: PromotionLike): string {
  switch (p.conditionType) {
    case 'MINIMUM_PURCHASE': return `Bill ≥ ${money(p.minPurchaseAmount ?? 0)}`;
    case 'REPEAT_CUSTOMERS': return 'Repeat customers';
    case 'PRODUCT_SPECIFIC': return 'Chosen items only';
    default: return 'Everyone';
  }
}

/** One line a cashier or owner can read: what the till will do. */
export function summarize(p: PromotionLike): string {
  const n = itemCount(p);
  const value = Number(p.discountValue) || 0;
  if (value <= 0) return 'Enter a discount value.';
  if (p.conditionType === 'PRODUCT_SPECIFIC' && n === 0) return 'Choose the items this promotion applies to.';

  const what = p.discountType === 'PERCENTAGE'
    ? `${value}% off ${n > 0 ? `each unit of ${n} chosen item${n === 1 ? '' : 's'}` : 'every product'}`
    : n > 0
      ? `${money(value)} off each unit of ${n} chosen item${n === 1 ? '' : 's'}`
      : `${money(value)} off the bill`;
  const who = p.conditionType === 'MINIMUM_PURCHASE'
    ? ` when the bill reaches ${money(p.minPurchaseAmount ?? 0)}`
    : p.conditionType === 'REPEAT_CUSTOMERS'
      ? ' for customers who have bought before'
      : '';
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}${who}, ${formatDay(p.startDate)} – ${formatDay(p.endDate)}.`;
}
