import { describe, it, expect, vi } from 'vitest';

// computeLine's module graph reaches the API client, which reads localStorage
// at load time; the node test environment has none.
vi.hoisted(() => {
  const g = globalThis as { localStorage?: unknown };
  g.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
});

import { cartPromotionAllowances, syncPromotionDiscounts } from '../promotions';
import { computeLine, type CartItem, type DiscountType } from '../../components/sale/types';
import { validateCart } from '../../components/sale/cart-rules';
import type { Product, ProductVariant, Promotion } from '../../types/pos';

/**
 * Same scenarios as the server's promotions.test.ts — the till must post
 * discounts the API recognises as promotional.
 */

let nextId = 1;

function item(o: {
  qty: number;
  price?: number;
  discount?: number;
  discountType?: DiscountType;
  discountAuto?: boolean;
  avgCostPrice?: number;
  saleBelowCost?: boolean;
}): CartItem {
  const id = nextId++;
  const product = {
    id, name: `P${id}`, categoryId: 1, totalStock: 100, avgCostPrice: o.avgCostPrice ?? 60,
    reorderLevel: 0, allowNegative: false, active: true, saleBelowCost: o.saleBelowCost ?? false,
    taxRate: 0, taxMethod: 'EXCLUSIVE' as const, hsCode: '',
  } as unknown as Product;
  const variant = {
    id: id * 10, productId: id, name: 'Unit', barcode: `BC${id}`, price: o.price ?? 100,
    factor: 1, isDefault: true, product,
  } as unknown as ProductVariant;
  return {
    product, variant, qty: o.qty, priceType: 'MRP',
    price: o.price ?? 100, discount: o.discount ?? 0, discountType: o.discountType ?? 'FIXED',
    discountAuto: o.discountAuto, taxRate: 0, taxMethod: 'EXCLUSIVE', hsCode: '',
  };
}

let nextPromo = 1;
const promo = (o: Partial<Promotion> & { variantIds?: number[] } = {}): Promotion => ({
  id: o.id ?? nextPromo++,
  name: o.name ?? 'Promo',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  discountType: o.discountType ?? 'PERCENTAGE',
  discountValue: o.discountValue ?? 10,
  conditionType: o.conditionType ?? 'ALL_CUSTOMERS',
  minPurchaseAmount: o.minPurchaseAmount ?? null,
  active: true,
  promotionItems: (o.variantIds ?? []).map((variantId, i) => ({ id: i + 1, promotionId: 0, variantId })),
});

const total = (cart: CartItem[], invoiceDiscount = 0) =>
  cart.reduce((a, i) => a + computeLine(i).lineTotal, 0) - invoiceDiscount;

describe('till promotions: the Discount field', () => {
  it('fills a percentage promotion in as "10 %"', () => {
    const [a] = syncPromotionDiscounts([item({ qty: 1, price: 200, avgCostPrice: 100 })], [promo({ discountValue: 10 })]);
    expect([a.discountType, a.discount, a.promoAllowance]).toEqual(['PERCENTAGE', 10, 20]);
    expect(computeLine(a).lineTotal).toBe(180);
  });

  it('fills a fixed promotion in as a flat amount, on its listed products only', () => {
    const a = item({ qty: 1, price: 200, avgCostPrice: 100 });
    const b = item({ qty: 2, price: 50, avgCostPrice: 20 });
    const p = promo({ conditionType: 'PRODUCT_SPECIFIC', discountType: 'FIXED_AMOUNT', discountValue: 15, variantIds: [b.variant.id] });
    const [ra, rb] = syncPromotionDiscounts([a, b], [p]);
    expect(ra.discount).toBe(0);
    expect([rb.discountType, rb.discount]).toEqual(['FIXED', 15]);
  });

  it('caps a percentage at cost and shows the capped amount flat', () => {
    const [a] = syncPromotionDiscounts([item({ qty: 1, price: 100, avgCostPrice: 80 })], [promo({ discountValue: 50 })]);
    expect([a.discountType, a.discount]).toEqual(['FIXED', 20]);
  });

  it('leaves a discount the cashier typed alone', () => {
    const typed = item({ qty: 1, price: 200, avgCostPrice: 100, discount: 5, discountType: 'PERCENTAGE', discountAuto: false });
    const [a] = syncPromotionDiscounts([typed], [promo({ discountValue: 10 })]);
    expect(a.discount).toBe(5);
    expect(a.promoAllowance).toBe(20); // still known, for the limit check
  });

  it('clears the field again when the promotion stops applying', () => {
    const p = promo({ conditionType: 'MINIMUM_PURCHASE', minPurchaseAmount: 1000, discountValue: 10 });
    const [on] = syncPromotionDiscounts([item({ qty: 10, price: 100, avgCostPrice: 10 })], [p]);
    expect(on.discount).toBe(10);
    const [off] = syncPromotionDiscounts([{ ...on, qty: 9 }], [p]);
    expect(off.discount).toBe(0);
  });

  it('never touches a returned line', () => {
    const [a] = syncPromotionDiscounts([item({ qty: -1, price: 100, avgCostPrice: 10 })], [promo({ discountValue: 50 })]);
    expect(a.discount).toBe(0);
  });

  it('returns the same cart when nothing changes, so the sync effect settles', () => {
    const cart = syncPromotionDiscounts([item({ qty: 1, price: 200, avgCostPrice: 100 })], [promo({ discountValue: 10 })]);
    expect(syncPromotionDiscounts(cart, [promo({ discountValue: 10 })])).toBe(cart);
  });
});

describe('till promotions: the bill', () => {
  it('allows a fixed amount off the bill, trimmed to the margin after line discounts', () => {
    const a = item({ qty: 3, price: 100, avgCostPrice: 90, discount: 5 }); // margin 30 - 15
    expect(cartPromotionAllowances([a], [promo({ discountType: 'FIXED_AMOUNT', discountValue: 100 })]).bill?.amount).toBe(15);
  });

  it('matches the server total for a line + bill promotion sale', () => {
    // Server test "adds nothing to the posted discounts and records the promotion": 310.
    const promos = [promo({ id: 3, discountValue: 10 }), promo({ id: 4, discountType: 'FIXED_AMOUNT', discountValue: 50 })];
    const cart = syncPromotionDiscounts([item({ qty: 2, price: 200, avgCostPrice: 100 })], promos);
    const bill = cartPromotionAllowances(cart, promos).bill!.amount;
    expect(bill).toBe(50);
    expect(total(cart, bill)).toBe(310);
  });
});

describe('till promotions: cashier limit', () => {
  const limits = { allowPriceChange: true, maxDiscountPercent: 10, exemptFromLimits: false };

  it('does not count the promotional part against the limit', () => {
    const [a] = syncPromotionDiscounts([item({ qty: 1, price: 100, avgCostPrice: 10 })], [promo({ discountValue: 30 })]);
    expect(validateCart([{ ...a, discount: 35, discountAuto: false }], 0, limits)).toBeNull();
  });

  it('still holds the cashier to the limit on their own part', () => {
    const [a] = syncPromotionDiscounts([item({ qty: 1, price: 100, avgCostPrice: 10 })], [promo({ discountValue: 30 })]);
    expect(validateCart([{ ...a, discount: 50, discountAuto: false }], 0, limits)).toMatch(/above your 10% limit/);
  });

  it('exempts the bill promotion from the invoice limit', () => {
    const a = item({ qty: 1, price: 500, avgCostPrice: 10 });
    expect(validateCart([a], 150, { ...limits, maxDiscountPercent: 5 }, 150)).toBeNull();
    expect(validateCart([a], 150, { ...limits, maxDiscountPercent: 5 }, 0)).toMatch(/above your 5% limit/);
  });
});
