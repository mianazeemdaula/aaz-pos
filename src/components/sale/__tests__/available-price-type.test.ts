import { describe, it, expect } from 'vitest';
import { availablePriceType, getVariantPrice } from '../types';
import type { ProductVariant, Product } from '../../../types/pos';

const product = { avgCostPrice: 80 } as Product;
const variant = (v: Partial<ProductVariant>) => ({ price: 100, retail: null, wholesale: null, factor: 1, ...v }) as ProductVariant;

describe('availablePriceType', () => {
  it('keeps a rate the variant has', () => {
    expect(availablePriceType(variant({ wholesale: 90 }), 'Wholesale', product)).toBe('Wholesale');
    expect(availablePriceType(variant({ retail: 95 }), 'Retail', product)).toBe('Retail');
    expect(availablePriceType(variant({}), 'Cost', product)).toBe('Cost');
  });

  it('falls back to MRP when the variant has no such price', () => {
    expect(availablePriceType(variant({}), 'Wholesale', product)).toBe('MRP');
    expect(availablePriceType(variant({}), 'Retail', product)).toBe('MRP');
    expect(availablePriceType(variant({}), 'Cost', { avgCostPrice: 0 } as Product)).toBe('MRP');
  });

  it('prices a line at the rate it resolves to', () => {
    const v = variant({ wholesale: 90 });
    expect(getVariantPrice(v, availablePriceType(v, 'Wholesale', product), product)).toBe(90);
    expect(getVariantPrice(variant({}), availablePriceType(variant({}), 'Wholesale', product), product)).toBe(100);
  });
});
