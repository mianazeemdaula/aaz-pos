import { PromotionForm } from './PromotionForm';

/**
 * /promotions/:id/items — the promotion editor opened on its Items tab.
 * Kept as its own route so existing links and bookmarks still work.
 */
export function PromotionItems() {
  return <PromotionForm initialTab="products" />;
}
