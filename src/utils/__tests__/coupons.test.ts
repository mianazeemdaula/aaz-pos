import { describe, it, expect } from 'vitest';
import { bestCoupon, couponTillAmount, describeCoupon, isLuckyDrawOnly, luckyDrawEntries } from '../coupons';
import { luckyDrawSlips } from '../coupons';
import type { CartItem } from '../../components/sale/types';
import type { CouponCheck, Product, ProductVariant } from '../../types/pos';

const line = (qty: number, price: number, avgCost: number, saleBelowCost = false): CartItem => {
  const product = { id: 1, name: 'Tea', avgCostPrice: avgCost, saleBelowCost } as unknown as Product;
  const variant = { id: 10, name: 'unit', factor: 1, price, product } as unknown as ProductVariant;
  return {
    product, variant, qty, priceType: 'MRP', price, discount: 0, discountType: 'FIXED',
    taxRate: 0, taxMethod: 'EXCLUSIVE', hsCode: '',
  };
};

const coupon = (over: Partial<CouponCheck> = {}): CouponCheck => ({
  id: 1, code: 'EID500', discountType: 'FIXED_AMOUNT', discountValue: 500,
  maxDiscount: null, minPurchaseAmount: null, customerId: null, perCustomerLimit: null, ...over,
});

describe('couponTillAmount (mirror of the server rules)', () => {
  it('takes a fixed amount, but never below cost', () => {
    expect(couponTillAmount(coupon(), [line(10, 100, 40)], 0).amount).toBe(500);
    expect(couponTillAmount(coupon(), [line(10, 100, 60)], 0).amount).toBe(400);
  });

  it('takes a capped percentage of the bill after the bill promotion', () => {
    const c = coupon({ discountType: 'PERCENTAGE', discountValue: 10, maxDiscount: 50 });
    expect(couponTillAmount(c, [line(10, 100, 0, true)], 600).amount).toBe(40);
    expect(couponTillAmount(c, [line(10, 100, 0, true)], 0).amount).toBe(50);
  });

  it('reports how far the bill is below the minimum', () => {
    const r = couponTillAmount(coupon({ minPurchaseAmount: 1500 }), [line(10, 100, 40)], 0);
    expect(r).toMatchObject({ amount: 0, shortBy: 500 });
  });
});

describe('lucky draw', () => {
  it('earns one entry per full multiple of the minimum bill', () => {
    expect(luckyDrawEntries(15000, 5000)).toBe(3);
    expect(luckyDrawEntries(14999, 5000)).toBe(2);
    expect(luckyDrawEntries(5000, 5000)).toBe(1);
    expect(luckyDrawEntries(800, null)).toBe(1);
  });

  it('prints entries x copies slips, numbered, only on the first print', () => {
    const inv = { business_name: 'X', title: 'SALE INVOICE', invoice_no: '1', date_time: '', items: [], subtotal: 0, grand_total: 0 };
    const slips = luckyDrawSlips(inv, { coupon: { code: 'EID500', discount: 500, entries: 3 } }, { luckyDrawCopies: 2 });
    expect(slips).toHaveLength(6);
    expect(slips.map(s => s.lucky_draw_entry)).toEqual(['1 / 3', '1 / 3', '2 / 3', '2 / 3', '3 / 3', '3 / 3']);
    expect(slips.every(s => s.lucky_draw)).toBe(true);
    expect(luckyDrawSlips(inv, { coupon: { code: 'EID500', discount: 500, entries: 3 }, isDuplicate: true }, {})).toHaveLength(0);
    expect(luckyDrawSlips(inv, { coupon: null }, {})).toHaveLength(0);
  });
});

describe('bestCoupon (applied by the till itself)', () => {
  const small = coupon({ id: 1, code: 'SMALL', discountValue: 50 });
  const big = coupon({ id: 2, code: 'BIG', discountValue: 300, minPurchaseAmount: 2000 });

  it('takes the coupon worth most on the cart', () => {
    expect(bestCoupon([small, big], [line(30, 100, 10)], 0)?.coupon.code).toBe('BIG');
    expect(bestCoupon([small, big], [line(10, 100, 10)], 0)?.coupon.code).toBe('SMALL');
  });

  it('points to the nearest minimum when none applies yet, and nothing when there is none', () => {
    const r = bestCoupon([big], [line(15, 100, 10)], 0);
    expect(r).toMatchObject({ amount: 0, shortBy: 500 });
    expect(bestCoupon([], [line(15, 100, 10)], 0)).toBeNull();
  });
});

describe('lucky-draw-only coupons (no discount)', () => {
  const draw = coupon({ id: 3, code: 'DRAW', discountValue: 0, minPurchaseAmount: 1000, description: 'Motorbike' });

  it('applies with nothing off once the bill reaches the minimum', () => {
    expect(bestCoupon([draw], [line(15, 100, 10)], 0)).toMatchObject({ applies: true, amount: 0, shortBy: 0 });
    expect(bestCoupon([draw], [line(5, 100, 10)], 0)).toMatchObject({ applies: false, shortBy: 500 });
  });

  it('gives way to a discount coupon that applies, but beats one that does not yet', () => {
    const big = coupon({ id: 2, code: 'BIG', discountValue: 300, minPurchaseAmount: 2000 });
    expect(bestCoupon([big, draw], [line(15, 100, 10)], 0)?.coupon.code).toBe('DRAW');
    expect(bestCoupon([draw, big], [line(25, 100, 10)], 0)?.coupon.code).toBe('BIG');
  });
});

describe('gift coupons', () => {
  const gift = coupon({ id: 4, code: 'MUG', discountValue: 0, giftVariantId: 77, giftQty: 2, giftName: 'Mug', minPurchaseAmount: 1000 });

  it('apply with nothing off once the bill reaches the minimum, and say what is given', () => {
    expect(bestCoupon([gift], [line(15, 100, 10)], 0)).toMatchObject({ applies: true, amount: 0 });
    expect(describeCoupon(gift)).toBe('Free gift: 2 × Mug');
    expect(isLuckyDrawOnly(gift)).toBe(false);
  });

  it('beat a lucky-draw-only coupon that takes the same off', () => {
    const draw = coupon({ id: 5, code: 'DRAW', discountValue: 0, description: 'Bike' });
    expect(bestCoupon([draw, gift], [line(15, 100, 10)], 0)?.coupon.code).toBe('MUG');
  });

  it('are weighed by what the gift sells for against money off', () => {
    const tenOff = coupon({ id: 6, code: 'TEN', discountValue: 10 });
    const car = { ...gift, minPurchaseAmount: null, giftValue: 675 };
    expect(bestCoupon([tenOff, car], [line(15, 100, 10)], 0)?.coupon.code).toBe('MUG');
    expect(bestCoupon([tenOff, { ...car, giftValue: 5 }], [line(15, 100, 10)], 0)?.coupon.code).toBe('TEN');
  });
});
