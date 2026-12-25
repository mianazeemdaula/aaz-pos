import type { Product, ProductVariant } from '../../types/pos';
import { round2 } from '../../utils/calculations';

export { round2 };

export type PriceType = 'MRP' | 'Retail' | 'Wholesale' | 'Cost';
export type DiscountType = 'PERCENTAGE' | 'FIXED';

export interface CartItem {
  product: Product;
  variant: ProductVariant;
  qty: number;
  priceType: PriceType;
  price: number;
  discount: number;
  discountType: DiscountType;
  /**
   * The Discount field follows the running promotions until the cashier edits
   * it (default true). See utils/promotions.ts.
   */
  discountAuto?: boolean;
  /** Per-unit amount a running promotion covers — exempt from the cashier's limit. */
  promoAllowance?: number;
  /** Name of the promotion currently discounting this line, for the cart badge. */
  promoName?: string | null;
  taxRate: number;
  taxMethod: 'EXCLUSIVE' | 'INCLUSIVE';
  hsCode: string;
}

export interface CartItemProfitDetail {
  item: CartItem;
  unitCost: number;
  totalCost: number;
  unitPrice: number;
  netRevenue: number;
  profit: number;
  margin: number;
}

/**
 * Average cost of one unit of this variant, rounded UP to a whole rupee so a
 * "sell at cost" line never lands below cost (which the cost check would reject).
 */
export function roundedCostPrice(variant: ProductVariant, product?: Product): number {
  const avg = variant.product?.avgCostPrice ?? product?.avgCostPrice ?? 0;
  return Math.ceil(round2(avg * (variant.factor || 1)));
}

/**
 * The list a line can actually use: a variant without a retail or wholesale
 * price, or a product without a known cost, falls back to MRP.
 */
export function availablePriceType(variant: ProductVariant, pt: PriceType, product?: Product): PriceType {
  if (pt === 'Retail' && variant.retail == null) return 'MRP';
  if (pt === 'Wholesale' && variant.wholesale == null) return 'MRP';
  if (pt === 'Cost' && roundedCostPrice(variant, product) <= 0) return 'MRP';
  return pt;
}

export function getVariantPrice(variant: ProductVariant, pt: PriceType, product?: Product): number {
  if (pt === 'Cost') return roundedCostPrice(variant, product);
  if (pt === 'Retail' && variant.retail != null) return round2(variant.retail);
  if (pt === 'Wholesale' && variant.wholesale != null) return round2(variant.wholesale);
  return round2(variant.price);
}

export function computeLine(item: CartItem) {
  const gross = round2(item.qty * item.price);
  const discAmt = round2(item.discountType === 'FIXED' ? item.discount * item.qty : (gross * item.discount) / 100);
  const afterDisc = round2(gross - discAmt);
  let taxAmt: number;
  let lineTotal: number;
  if (item.taxMethod === 'INCLUSIVE' && item.taxRate > 0) {
    lineTotal = afterDisc;
    taxAmt = round2((afterDisc * item.taxRate) / (100 + item.taxRate));
  } else {
    taxAmt = round2((afterDisc * item.taxRate) / 100);
    lineTotal = round2(afterDisc + taxAmt);
  }
  return { gross, discAmt, afterDisc, taxAmt, lineTotal };
}

export function computeCartProfit(cart: CartItem[], invoiceDiscount: number = 0) {
  let totalRevenue = 0;
  let totalCost = 0;
  const items: CartItemProfitDetail[] = [];

  for (const item of cart) {
    const lc = computeLine(item);
    const netRevenue = round2(item.taxMethod === 'INCLUSIVE' ? lc.afterDisc - lc.taxAmt : lc.afterDisc);
    const unitCost = round2((item.variant.product?.avgCostPrice ?? item.product?.avgCostPrice ?? 0) * (item.variant.factor || 1));
    const itemTotalCost = round2(unitCost * item.qty);
    const itemProfit = round2(netRevenue - itemTotalCost);
    const itemMargin = netRevenue !== 0 ? round2((itemProfit / Math.abs(netRevenue)) * 100) : 0;

    totalRevenue = round2(totalRevenue + netRevenue);
    totalCost = round2(totalCost + itemTotalCost);

    items.push({
      item,
      unitCost,
      totalCost: itemTotalCost,
      unitPrice: round2(item.price),
      netRevenue,
      profit: itemProfit,
      margin: itemMargin,
    });
  }

  const profit = round2(totalRevenue - totalCost - invoiceDiscount);
  const margin = totalRevenue > 0 ? round2((profit / totalRevenue) * 100) : 0;

  return { totalRevenue: round2(totalRevenue), totalCost: round2(totalCost), profit, margin, items };
}

export const fmt = (n: number) =>
  `${round2(n).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function parseError(e: unknown, fallback: string): string {
  if (e instanceof Error) return e.message;
  const ae = e as any;
  if (ae?.error?.message) return ae.error.message;
  if (typeof ae?.message === 'string') return ae.message;
  return fallback;
}
