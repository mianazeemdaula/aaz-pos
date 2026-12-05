import type { Promotion } from '../types/pos';
import type { CartItem } from '../components/sale/types';
import { round2 } from './calculations';

/**
 * Promotions at the till — the client half of
 * aaz-pos-backend/src/services/sales/promotions.ts. Keep the two in step.
 *
 * A running promotion is written straight into the line's Discount field (and
 * a bill promotion into the Invoice discount field), where the cashier sees it
 * and may change it. Once the cashier edits a line's discount it is theirs:
 * the promotion stops touching it. The server recognises the part of each
 * discount a promotion covers and keeps it out of the cashier's limit.
 *
 *   PERCENTAGE                      % off the unit price, on each line in scope
 *   FIXED_AMOUNT, products listed   Rs off each unit of those products
 *   FIXED_AMOUNT, no products       Rs off the whole bill, once
 *
 * Scope is the promotion's product list (empty = everything). One promotion
 * per line (the biggest) and one on the bill. A line allowance never goes below
 * cost unless the product allows it; returned lines get nothing.
 *
 * REPEAT_CUSTOMERS promotions arrive pre-filtered by the server for the
 * selected customer (GET /promotions/active?customerId=).
 */

export interface LineAllowance {
  promotionId: number;
  name: string;
  /** Most the promotion may take off one unit. */
  perUnit: number;
  /** The promotion's percentage when it applies in full — shown as "10 %". */
  percent: number | null;
}

export interface BillAllowance {
  promotionId: number;
  name: string;
  amount: number;
}

const variantIdsOf = (p: Promotion): number[] => (p.promotionItems ?? []).map(i => i.variantId);

const isBill = (p: Promotion) => p.discountType === 'FIXED_AMOUNT' && variantIdsOf(p).length === 0;

/** The per-unit discount on a line, as posted to the API. */
const unitDiscount = (item: CartItem): number =>
  item.discountType === 'FIXED' ? item.discount : (item.price * item.discount) / 100;

const unitCost = (item: CartItem): number =>
  (item.variant.product?.avgCostPrice ?? item.product?.avgCostPrice ?? 0) * (item.variant.factor || 1);

const allowsBelowCost = (item: CartItem): boolean =>
  !!(item.variant.product?.saleBelowCost ?? item.product?.saleBelowCost);

function eligible(p: Promotion, gross: number): boolean {
  if (!(Number(p.discountValue) > 0)) return false;
  switch (p.conditionType) {
    case 'ALL_CUSTOMERS':
    case 'REPEAT_CUSTOMERS':
      return true;
    case 'MINIMUM_PURCHASE':
      return gross >= (Number(p.minPurchaseAmount) || 0);
    case 'PRODUCT_SPECIFIC':
      return variantIdsOf(p).length > 0;
    default:
      return false;
  }
}

/** What each running promotion allows on this cart. */
export function cartPromotionAllowances(
  cart: CartItem[],
  promotions: Promotion[]
): { lines: (LineAllowance | null)[]; bill: BillAllowance | null } {
  const gross = cart
    .filter(i => i.qty > 0)
    .reduce((s, i) => round2(s + round2(round2(i.price) * i.qty)), 0);
  const active = promotions.filter(p => eligible(p, gross));

  const lines = cart.map((item): LineAllowance | null => {
    if (item.qty <= 0 || active.length === 0) return null;
    const price = round2(item.price);
    const room = Math.max(0, round2(allowsBelowCost(item) ? price : price - unitCost(item)));
    if (room <= 0) return null;

    let best: LineAllowance | null = null;
    for (const p of active) {
      if (isBill(p)) continue;
      const ids = variantIdsOf(p);
      if (ids.length > 0 && !ids.includes(item.variant.id)) continue;
      const full = p.discountType === 'PERCENTAGE'
        ? round2((price * Math.min(Number(p.discountValue), 100)) / 100)
        : round2(Number(p.discountValue));
      const perUnit = round2(Math.min(full, room));
      if (perUnit > 0 && (!best || perUnit > best.perUnit)) {
        best = {
          promotionId: p.id,
          name: p.name,
          perUnit,
          percent: p.discountType === 'PERCENTAGE' && perUnit === full ? Math.min(Number(p.discountValue), 100) : null,
        };
      }
    }
    return best;
  });

  // Bill: the margin left after the line discounts as they stand.
  let netSubtotal = 0;
  let marginCost = 0;
  let marginNet = 0;
  let hasMarginLimit = false;
  for (const i of cart) {
    if (i.qty <= 0) continue;
    const netUnit = round2(round2(i.price) - round2(unitDiscount(i)));
    netSubtotal = round2(netSubtotal + round2(netUnit * i.qty));
    if (i.variant.product && !allowsBelowCost(i)) {
      marginCost += unitCost(i) * i.qty;
      marginNet += netUnit * i.qty;
      hasMarginLimit = true;
    }
  }
  const room = Math.max(0, round2(hasMarginLimit ? Math.min(netSubtotal, marginNet - marginCost) : netSubtotal));

  let bill: BillAllowance | null = null;
  if (room > 0) {
    for (const p of active) {
      if (!isBill(p)) continue;
      const amount = round2(Math.min(Number(p.discountValue), room));
      if (amount > 0 && (!bill || amount > bill.amount)) bill = { promotionId: p.id, name: p.name, amount };
    }
  }

  return { lines, bill };
}

/**
 * Write the running promotions into the Discount field of every line the
 * cashier has not edited, and record each line's allowance (used to keep the
 * promotional part out of the cashier's limit). Returns the same array when
 * nothing changes, so it is safe to call from an effect.
 */
export function syncPromotionDiscounts(cart: CartItem[], promotions: Promotion[]): CartItem[] {
  const { lines } = cartPromotionAllowances(cart, promotions);
  let changed = false;

  const next = cart.map((item, i) => {
    const a = lines[i];
    const allowance = a?.perUnit ?? 0;
    let updated: CartItem = item;

    const name = a?.name ?? null;
    if ((item.promoAllowance ?? 0) !== allowance || (item.promoName ?? null) !== name) {
      updated = { ...updated, promoAllowance: allowance, promoName: name };
    }

    if (item.discountAuto !== false && item.qty > 0) {
      const target = a
        ? a.percent !== null
          ? { discountType: 'PERCENTAGE' as const, discount: a.percent }
          : { discountType: 'FIXED' as const, discount: a.perUnit }
        : { discountType: item.discountType, discount: 0 };
      if (item.discount !== target.discount || item.discountType !== target.discountType) {
        updated = { ...updated, ...target };
      }
    }

    if (updated !== item) changed = true;
    return updated;
  });

  return changed ? next : cart;
}
