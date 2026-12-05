import type { CouponCheck } from '../types/pos';
import type { CartItem } from '../components/sale/types';
import { maxInvoiceDiscount, netUnitPrice, sellingLines } from '../components/sale/cart-rules';
import { round2 } from './calculations';
import type { ThermalInvoiceData } from './thermalPrinter';

/**
 * Coupons at the till — the client half of
 * aaz-pos-backend/src/services/sales/coupons.ts. Keep the two in step.
 *
 * The bill is the selling lines after item discounts and the bill promotion.
 * PERCENTAGE takes a share of it (capped at maxDiscount), FIXED_AMOUNT a flat
 * sum; neither takes the bill below cost (unless every product allows it).
 */
export function couponTillAmount(
  c: CouponCheck,
  cart: CartItem[],
  billPromotionAmount: number,
): { amount: number; billNet: number; shortBy: number } {
  const netSubtotal = round2(sellingLines(cart).reduce((sum, i) => sum + round2(netUnitPrice(i) * i.qty), 0));
  const promo = round2(billPromotionAmount || 0);
  const billNet = Math.max(0, round2(netSubtotal - promo));

  const min = Number(c.minPurchaseAmount) || 0;
  if (min > 0 && billNet < min) return { amount: 0, billNet, shortBy: round2(min - billNet) };

  const value = Number(c.discountValue) || 0;
  let face = 0;
  if (value > 0 && billNet > 0) {
    if (c.discountType === 'PERCENTAGE') {
      face = round2((billNet * Math.min(value, 100)) / 100);
      const cap = Number(c.maxDiscount);
      if (Number.isFinite(cap) && cap > 0) face = Math.min(face, round2(cap));
    } else {
      face = round2(Math.min(value, billNet));
    }
  }

  const margin = maxInvoiceDiscount(cart);
  const room = Math.max(0, round2(Math.min(netSubtotal, margin ?? Number.POSITIVE_INFINITY) - promo));
  return { amount: round2(Math.min(face, room)), billNet, shortBy: 0 };
}

/**
 * The coupon the till applies by itself: the one worth most on this cart. When
 * the bill reaches no coupon's minimum yet, the nearest one, so the till can say
 * how much more buys it.
 */
export function bestCoupon(
  coupons: CouponCheck[],
  cart: CartItem[],
  billPromotionAmount: number,
): { coupon: CouponCheck; amount: number; billNet: number; shortBy: number; applies: boolean } | null {
  let best: ReturnType<typeof bestCoupon> = null;
  // Worth to the customer: money off plus what a gift sells for.
  const worth = (r: { coupon: CouponCheck; amount: number }) => r.amount + (r.coupon.giftVariantId ? Number(r.coupon.giftValue) || 0 : 0);
  for (const coupon of coupons) {
    const r = { coupon, ...couponTillAmount(coupon, cart, billPromotionAmount) };
    // A lucky-draw or gift coupon applies with nothing off; a discount one only when it takes something off.
    const applies = r.shortBy === 0 && (r.amount > 0 || !(Number(coupon.discountValue) > 0) || !!coupon.giftVariantId);
    const better = !best
      || (applies && !best.applies)
      || (applies && best.applies && worth(r) > worth(best))
      // Same worth: a free gift beats none.
      || (applies && best.applies && worth(r) === worth(best) && !!coupon.giftVariantId && !best.coupon.giftVariantId)
      || (!applies && !best.applies && r.shortBy > 0 && (best.shortBy === 0 || r.shortBy < best.shortBy));
    if (better) best = { ...r, applies };
  }
  return best && (best.applies || best.shortBy > 0) ? best : null;
}

/** A coupon with no discount and no gift: it only enters the bill in the lucky draw; its description is the prize. */
export const isLuckyDrawOnly = (c: Pick<CouponCheck, 'discountValue' | 'giftVariantId'>) =>
  !(Number(c.discountValue) > 0) && !c.giftVariantId;

/** "Mug" or "Mug (Box of 6)" — how a gift item is named on the till, the page and the invoice. */
export const giftLabel = (v?: { name: string; product: { name: string } } | null): string | null =>
  v ? (v.name && v.name.toLowerCase() !== 'unit' ? `${v.product.name} (${v.name})` : v.product.name) : null;

/** "Rs 500 off" / "10% off (max Rs 300)" */
export function describeCoupon(
  c: Pick<CouponCheck, 'discountType' | 'discountValue' | 'maxDiscount' | 'description' | 'giftVariantId' | 'giftQty' | 'giftName'>,
): string {
  if (c.giftVariantId) {
    const gift = `Free gift: ${c.giftQty ?? 1} × ${c.giftName ?? 'item'}`;
    return Number(c.discountValue) > 0 ? `${describeCoupon({ ...c, giftVariantId: null })} + ${gift.toLowerCase()}` : gift;
  }
  if (isLuckyDrawOnly(c)) return `Lucky draw${c.description ? `: ${c.description}` : ''}`;
  if (c.discountType === 'PERCENTAGE') {
    return `${c.discountValue}% off${c.maxDiscount ? ` (max Rs ${c.maxDiscount})` : ''}`;
  }
  return `Rs ${c.discountValue} off`;
}

/**
 * Lucky-draw entries a coupon sale earns: one per full multiple of the
 * coupon's minimum bill (Rs 15,000 on a Rs 5,000 coupon = 3). No minimum = 1.
 */
export function luckyDrawEntries(billNet: number, minPurchaseAmount?: number | null): number {
  const min = Number(minPurchaseAmount) || 0;
  if (min <= 0) return 1;
  return Math.max(1, Math.floor((round2(billNet) + 0.001) / min));
}

// shortcut: hard cap on slips per sale so a huge bill cannot empty the paper roll; raise if a shop needs more.
const MAX_LUCKY_DRAW_SLIPS = 50;

/**
 * Lucky-draw slips for the box: one per entry the coupon sale earned, times the
 * copies-per-entry setting. Only on the first print of a coupon sale.
 */
export function luckyDrawSlips(
    invoice: ThermalInvoiceData,
    input: { coupon?: { code: string; discount: number; entries?: number } | null; isDuplicate?: boolean },
    company: Record<string, any>,
): ThermalInvoiceData[] {
    if (!input.coupon || input.isDuplicate) return [];
    const entries = Math.max(1, Math.floor(input.coupon.entries ?? 1));
    const perEntry = Math.min(10, Math.max(1, Math.floor(Number(company.luckyDrawCopies) || 1)));
    const slips: ThermalInvoiceData[] = [];
    for (let e = 1; e <= entries && slips.length < MAX_LUCKY_DRAW_SLIPS; e++) {
        for (let c = 0; c < perEntry && slips.length < MAX_LUCKY_DRAW_SLIPS; c++) {
            slips.push({ ...invoice, lucky_draw: true, lucky_draw_entry: `${e} / ${entries}` });
        }
    }
    return slips;
}
