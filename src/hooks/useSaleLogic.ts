import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { saleService, heldService, productService, accountService, promotionService, couponService } from '../services/pos.service';
import { bestCoupon, isLuckyDrawOnly, luckyDrawEntries } from '../utils/coupons';
import { cartPromotionAllowances, syncPromotionDiscounts } from '../utils/promotions';
import { useSaleSettings } from '../hooks/useSaleSettings';
import { useGlobalSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts';
import { fbrService } from '../services/fbr.service';
import { FBRPaymentMode, FBRInvoiceType } from '../types/fbr';
import { type SaleInvoiceData } from '../utils/invoices';
import { loadThermalConfig, openCashDrawer, shouldOpenDrawerForSale } from '../utils/thermalPrinter';
import type { Product, ProductVariant, Customer, Account, HeldSale, Promotion, CouponCheck } from '../types/pos';
import type { CartItem, PriceType, DiscountType } from '../components/sale/types';
import { getVariantPrice, availablePriceType, computeLine, computeCartProfit, parseError, round2 } from '../components/sale/types';
import {
  hasAnyReturnLine,
  resolveParentSaleId,
  sellingGross,
  signedPaymentAmount,
  validateCart,
  validateRefundSettlement,
} from '../components/sale/cart-rules';

export function useSaleLogic() {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [note, setNote] = useState('');
  const [invoiceDiscount, setInvoiceDiscountState] = useState<number>(0);
  // The Invoice discount field follows a running bill promotion until the
  // cashier types in it.
  const [invoiceDiscountAuto, setInvoiceDiscountAuto] = useState(true);
  const setInvoiceDiscount = useCallback((v: number) => {
    setInvoiceDiscountAuto(false);
    setInvoiceDiscountState(v);
  }, []);

  const [barcode, setBarcode] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState('');

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountAmounts, setAccountAmounts] = useState<Record<number, string>>({});

  const [showProductModal, setShowProductModal] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showProfitModal, setShowProfitModal] = useState(false);

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [showNewCustomer, setShowNewCustomer] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [pendingPrintData, setPendingPrintData] = useState<SaleInvoiceData | null>(null);
  const [returnMode, setReturnMode] = useState(false);
  // Original invoice the returned lines came from. Optional: the API only
  // insists on it for a standalone refund, not for a counter exchange.
  const [originalInvoiceId, setOriginalInvoiceId] = useState('');

  const {
    allowPriceChange,
    allowDiscountTypeSwitch,
    allowCartProfitView,
    maxDiscountPercent,
    exemptFromLimits,
    saleDefaultDiscountType,
  } = useSaleSettings();
  const tillLimits = { allowPriceChange, maxDiscountPercent, exemptFromLimits };
  // Adding a customer is the Customers module; the API refuses it without the
  // permission, so the shortcut must not offer it either.
  const { hasPermission } = useGlobalSettings();
  const canCreateCustomer = hasPermission('customers', 'edit');

  const barcodeRef = useRef<HTMLInputElement>(null);
  const customerInputRef = useRef<HTMLInputElement>(null);
  const firstAccountRef = useRef<HTMLInputElement>(null);
  const lastQtyRef = useRef<HTMLInputElement>(null);

  const submitRef = useRef<() => void>(() => {});
  const clearCartRef = useRef<() => void>(() => {});
  const holdSaleRef = useRef<() => void>(() => {});

  useEffect(() => {
    accountService
      .list({ pageSize: 100 })
      .then(r => {
        setAccounts(r.data.filter(a => a.type === 'ASSET'));
      })
      .catch(e => {
        console.error('[load accounts]', e);
      });
  }, []);

  // Promotions running today, for this customer (REPEAT_CUSTOMERS offers are
  // filtered server-side). Refreshed every few minutes so an offer that starts
  // or ends mid-shift is picked up without reloading the till.
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const customerId = customer?.id;
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      promotionService
        .getActive(customerId ? { customerId } : undefined)
        .then(list => { if (!cancelled) setPromotions(Array.isArray(list) ? list : []); })
        .catch(e => console.error('[load promotions]', e));
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [customerId]);

  // Write running promotions into the Discount fields the cashier has not
  // edited. syncPromotionDiscounts returns the same array when nothing
  // changes, so this settles after one pass.
  useEffect(() => {
    setCart(prev => syncPromotionDiscounts(prev, promotions));
  }, [cart, promotions]);

  const billAllowanceInfo = useMemo(() => cartPromotionAllowances(cart, promotions).bill, [cart, promotions]);
  const billAllowance = billAllowanceInfo?.amount ?? 0;
  useEffect(() => {
    if (invoiceDiscountAuto) setInvoiceDiscountState(billAllowance);
  }, [billAllowance, invoiceDiscountAuto]);
  // Shown beside the Invoice discount field while the offer is (part of) it.
  const billPromotion =
    billAllowanceInfo && invoiceDiscount > 0
      ? { name: billAllowanceInfo.name, amount: Math.min(billAllowanceInfo.amount, invoiceDiscount) }
      : null;

  // Coupons apply by themselves: the till loads those running for this customer
  // and takes the one worth most on the cart (bill minimum, percentage, cost floor).
  // Its amount is posted inside the invoice discount; the sale re-checks it.
  const [availableCoupons, setAvailableCoupons] = useState<CouponCheck[]>([]);
  const [couponsVersion, setCouponsVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    couponService
      .available(customer?.id)
      .then(list => { if (!cancelled) setAvailableCoupons(list); })
      .catch(() => { if (!cancelled) setAvailableCoupons([]); });
    return () => { cancelled = true; };
  }, [customer?.id, couponsVersion]);
  // Coupons the cashier took off this bill; they apply again from the next sale.
  const [skippedCouponIds, setSkippedCouponIds] = useState<number[]>([]);
  const couponInfo = useMemo(
    () =>
      cart.length === 0 || hasAnyReturnLine(cart)
        ? null
        : bestCoupon(availableCoupons.filter(c => !skippedCouponIds.includes(c.id)), cart, billPromotion?.amount ?? 0),
    [availableCoupons, skippedCouponIds, cart, billPromotion?.amount],
  );
  const removeCoupon = useCallback(() => {
    if (couponInfo) setSkippedCouponIds(ids => [...ids, couponInfo.coupon.id]);
  }, [couponInfo]);
  const restoreCoupons = useCallback(() => setSkippedCouponIds([]), []);
  const coupon = couponInfo?.coupon ?? null;
  const couponDiscount = couponInfo?.amount ?? 0;
  /** Everything taken off the bill: cashier's / promotion invoice discount plus the coupon. */
  const totalInvoiceDiscount = round2(invoiceDiscount + couponDiscount);
  const cartProfitInfo = computeCartProfit(cart, totalInvoiceDiscount);

  const subtotal = cart.reduce((a, i) => a + i.qty * i.price, 0);
  const itemDiscountTotal = cart.reduce((a, i) => a + computeLine(i).discAmt, 0);
  const taxTotal = cart.reduce((a, i) => a + computeLine(i).taxAmt, 0);
  const grandTotal = cart.reduce((a, i) => a + computeLine(i).lineTotal, 0) - totalInvoiceDiscount;
  const isReturnCart = grandTotal < -0.01;
  // Any negative line at all — a cart can hold returns without netting negative.
  const hasReturnLines = hasAnyReturnLine(cart);

  // The largest invoice discount this cashier may apply: their percentage
  // limit against the gross value of the lines actually being sold.
  const maxInvoiceDiscount =
    exemptFromLimits || maxDiscountPercent === null
      ? null
      : round2((sellingGross(cart) * maxDiscountPercent) / 100 + billAllowance);

  const paidTotal = Object.values(accountAmounts).reduce((a, v) => a + (parseFloat(v) || 0), 0);
  // On a refund cart the account amounts are money paid out, so "change" is
  // what has been refunded beyond what is owed (negative = still to refund).
  const refundDue = isReturnCart ? -grandTotal : 0;
  const change = isReturnCart ? paidTotal - refundDue : paidTotal - grandTotal;

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const addToCart = useCallback(
    (product: Product, variant: ProductVariant, requested?: PriceType) => {
      // New lines start on the customer's default rate unless the caller chose one.
      const priceType = availablePriceType(variant, requested ?? customer?.defaultPriceType ?? 'MRP', product);
      const enrichedVariant = { ...variant, product };
      setCart(prev => {
        const idx = prev.findIndex(i => i.variant.id === variant.id);
        if (idx >= 0) {
          // A re-scan bumps the quantity AND moves the line to the top, so the
          // item just scanned is always the first row (and the one F3 edits).
          const bumped = { ...prev[idx], qty: returnMode ? prev[idx].qty - 1 : prev[idx].qty + 1 };
          return [bumped, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
        }
        return [
          {
            product,
            variant: enrichedVariant,
            qty: returnMode ? -1 : 1,
            priceType,
            price: getVariantPrice(variant, priceType, product),
            discount: 0,
            // New lines start with the type set in Settings → Sales & Inventory Rules.
            discountType: saleDefaultDiscountType as DiscountType,
            discountAuto: true,
            taxRate: product.taxRate ?? 0,
            taxMethod: product.taxMethod ?? 'EXCLUSIVE',
            hsCode: product.hsCode ?? '',
          },
          ...prev,
        ];
      });
      // The scan field was already cleared on Enter (see handleBarcodeEnter);
      // clearing it again here would wipe the next barcode being scanned.
      setTimeout(() => barcodeRef.current?.focus(), 30);
    },
    [returnMode, saleDefaultDiscountType, customer?.defaultPriceType]
  );

  const handleBarcodeEnter = useCallback(
    async (bc: string) => {
      const cleanBc = bc.trim();
      if (!cleanBc) return;
      // Clear at once, before the lookup: a scanner types the next barcode while
      // this one is still loading, and a late clear would erase it.
      setBarcode('');
      setBarcodeLoading(true);
      setBarcodeError('');
      try {
        const variant = await productService.getVariantByBarcode(cleanBc);
        if (variant && variant.product) {
          const fullProduct = variant.product as Product;
          const matchedVariant = fullProduct.variants?.find(v => v.id === variant.id || v.barcode === variant.barcode) ?? variant;
          addToCart(fullProduct, matchedVariant);
        }
      } catch {
        setBarcodeError(`"${cleanBc}" not found`);
        setTimeout(() => setBarcodeError(''), 2500);
      } finally {
        setBarcodeLoading(false);
      }
    },
    [addToCart]
  );

  const updateQty = (idx: number, delta: number) =>
    setCart(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const currentQty = item.qty || 0;
        const newQty = returnMode
          ? Math.min(-1, currentQty + delta)
          : Math.max(1, currentQty + delta);
        return { ...item, qty: newQty };
      })
    );

  const updateField = (idx: number, field: 'price' | 'discount' | 'qty', val: number) =>
    setCart(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        if (field === 'qty') {
          const cleanVal = isNaN(val) ? 0 : val;
          const newQty = returnMode
            ? (cleanVal === 0 ? 0 : -Math.abs(cleanVal))
            : Math.max(0, cleanVal);
          return { ...item, qty: newQty };
        }
        // Typing a discount makes it the cashier's: promotions stop updating it.
        if (field === 'discount') return { ...item, discount: val, discountAuto: false };
        return { ...item, [field]: val };
      })
    );

  const removeItem = (idx: number) => setCart(prev => prev.filter((_, i) => i !== idx));

  const changeVariant = (idx: number, variantId: number) => {
    setCart(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const newVariant = item.product.variants?.find(v => v.id === variantId);
        if (!newVariant) return item;
        const enrichedVariant = { ...newVariant, product: item.product };
        return { ...item, variant: enrichedVariant, price: getVariantPrice(newVariant, item.priceType, item.product) };
      })
    );
  };

  // A customer with a default rate, picked after lines are in the cart, asks
  // before repricing them; the cashier can keep the current prices.
  const [rateConfirm, setRateConfirm] = useState<{ customer: Customer; count: number } | null>(null);

  const selectCustomer = (c: Customer | null) => {
    setCustomer(c);
    const pt = c?.defaultPriceType;
    if (!c || !pt) return;
    const differing = cart.filter(i => i.priceType !== availablePriceType(i.variant, pt, i.product)).length;
    if (differing > 0) setRateConfirm({ customer: c, count: differing });
  };

  const applyCustomerRates = () => {
    const pt = rateConfirm?.customer.defaultPriceType;
    if (pt) {
      setCart(prev => prev.map(item => {
        const next = availablePriceType(item.variant, pt, item.product);
        return { ...item, priceType: next, price: getVariantPrice(item.variant, next, item.product) };
      }));
    }
    setRateConfirm(null);
  };

  const changePriceType = (idx: number, pt: PriceType) => {
    setCart(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        return { ...item, priceType: pt, price: getVariantPrice(item.variant, pt, item.product) };
      })
    );
  };

  const toggleDiscountType = (idx: number) => {
    setCart(prev =>
      prev.map((ci, i) =>
        i === idx
          ? { ...ci, discountType: ci.discountType === 'PERCENTAGE' ? 'FIXED' : 'PERCENTAGE', discount: 0, discountAuto: false }
          : ci
      )
    );
  };

  const clearCart = useCallback(() => {
    setCart([]);
    setCustomer(null);
    setNote('');
    setInvoiceDiscountState(0);
    setInvoiceDiscountAuto(true);
    // Uses were just counted against a limit: reload what is still available.
    setCouponsVersion(v => v + 1);
    setSkippedCouponIds([]);
    setAccountAmounts({});
    setOriginalInvoiceId('');
    setTimeout(() => barcodeRef.current?.focus(), 30);
  }, []);

  const holdSale = async () => {
    if (!cart.length) return;
    try {
      await heldService.createSale({
        saleData: {
          discount: invoiceDiscount,
          note,
          customerId: customer?.id,
          customerSnapshot: customer ? { id: customer.id, name: customer.name } : null,
          items: cart.map(i => ({
            variantId: i.variant.id,
            qty: i.qty,
            price: i.price,
            discount: i.discount,
            discountType: i.discountType,
            discountAuto: i.discountAuto !== false,
            priceType: i.priceType,
            taxMethod: i.taxMethod,
            variantSnapshot: {
              id: i.variant.id,
              productId: i.variant.productId,
              name: i.variant.name,
              barcode: i.variant.barcode,
              price: i.variant.price,
              retail: i.variant.retail,
              wholesale: i.variant.wholesale,
              factor: i.variant.factor,
              isDefault: i.variant.isDefault,
              product: i.variant.product
                ? {
                    id: i.variant.product.id,
                    name: i.variant.product.name,
                    taxRate: i.variant.product.taxRate,
                    taxMethod: i.variant.product.taxMethod,
                    hsCode: i.variant.product.hsCode,
                    totalStock: i.variant.product.totalStock,
                    category: i.variant.product.category,
                    brand: i.variant.product.brand,
                  }
                : null,
            },
            productSnapshot: i.product
              ? {
                  id: i.product.id,
                  name: i.product.name,
                  taxRate: i.product.taxRate,
                  taxMethod: i.product.taxMethod,
                  hsCode: i.product.hsCode,
                  variants: i.product.variants?.map(v => ({
                    id: v.id,
                    productId: v.productId,
                    name: v.name,
                    barcode: v.barcode,
                    price: v.price,
                    retail: v.retail,
                    wholesale: v.wholesale,
                    factor: v.factor,
                    isDefault: v.isDefault,
                  })),
                }
              : null,
          })),
        },
      });
      clearCart();
      showToast('success', 'Sale held • press F9 to resume');
    } catch (e: unknown) {
      console.error('[holdSale]', e);
      showToast('error', parseError(e, 'Failed to hold'));
    }
  };

  const loadHeldSale = useCallback(
    async (held: HeldSale) => {
      const data = held.saleData as any;
      const items: any[] = data?.items ?? [];
      const newCart: CartItem[] = items.map((item: any) => {
        const snap = item.variantSnapshot as any;
        const prodSnap = item.productSnapshot as any;
        const variant: ProductVariant = snap?.id
          ? snap
          : {
              id: item.variantId,
              productId: 0,
              name: `Variant #${item.variantId}`,
              barcode: '',
              price: item.price ?? 0,
              retail: null,
              wholesale: null,
              factor: 1,
              isDefault: true,
            };
        const product: Product = prodSnap?.id
          ? prodSnap
          : snap?.product
          ? {
              id: snap.product.id,
              name: snap.product.name,
              categoryId: 0,
              totalStock: snap.product.totalStock ?? 0,
              avgCostPrice: 0,
              reorderLevel: 0,
              allowNegative: false,
              active: true,
              taxRate: snap.product.taxRate ?? 0,
              taxMethod: snap.product.taxMethod ?? item.taxMethod ?? 'EXCLUSIVE',
              hsCode: snap.product.hsCode ?? '',
              category: snap.product.category,
              brand: snap.product.brand,
              variants: prodSnap?.variants ?? [variant],
            }
          : {
              id: 0,
              name: variant.name,
              categoryId: 0,
              totalStock: 0,
              avgCostPrice: 0,
              reorderLevel: 0,
              allowNegative: false,
              active: true,
              taxRate: 0,
              taxMethod: 'EXCLUSIVE' as const,
              hsCode: '',
              variants: [variant],
            };
        return {
          product,
          variant: { ...variant, product },
          qty: item.qty ?? 1,
          priceType: (item.priceType as PriceType) ?? 'MRP',
          price: item.price ?? 0,
          discount: item.discount ?? 0,
          discountType: (item.discountType as DiscountType) ?? 'PERCENTAGE',
          // Held before promotions existed: a typed discount stays the cashier's.
          discountAuto: typeof item.discountAuto === 'boolean' ? item.discountAuto : !(item.discount > 0),
          taxRate: product.taxRate ?? 0,
          taxMethod: product.taxMethod ?? 'EXCLUSIVE',
          hsCode: product.hsCode ?? '',
        };
      });
      setCart(newCart);
      setInvoiceDiscountState(data?.discount ?? 0);
      setInvoiceDiscountAuto(!(data?.discount > 0));
      setNote(data?.note ?? '');
      if (data?.customerSnapshot) setCustomer(data.customerSnapshot as Customer);
      try {
        await heldService.resumeSale(held.id);
      } catch (e) {
        console.error('[resumeSale]', e);
      }
      showToast('success', `Loaded held sale #${held.id}`);
      setTimeout(() => barcodeRef.current?.focus(), 50);
    },
    [showToast]
  );

  const submit = useCallback(async () => {
    if (!cart.length) return showToast('error', 'Cart is empty');
    if (!isReturnCart && paidTotal < grandTotal - 0.01 && !customer) {
      return showToast('error', 'Payment is short. Enter the received amount.');
    }
    if (isReturnCart) {
      const refundError = validateRefundSettlement({ refundDue, refunded: paidTotal, hasCustomer: !!customer });
      if (refundError) return showToast('error', refundError);
    }

    // Cost-price and discount policy. Returned lines (qty < 0) are exempt —
    // see components/sale/cart-rules.ts.
    // The coupon is the shop's discount, like a bill promotion: exempt from the cashier's limit.
    const cartError = validateCart(cart, totalInvoiceDiscount, tillLimits, billAllowance + couponDiscount);
    if (cartError) return showToast('error', cartError);

    setSaving(true);
    try {
      const paymentEntries = accounts
        .filter(a => (parseFloat(accountAmounts[a.id] || '0') || 0) > 0)
        .map(a => ({
          amount: signedPaymentAmount(parseFloat(accountAmounts[a.id]) || 0, isReturnCart),
          accountId: a.id,
          changeAmount: 0,
        }));

      const salePayload = {
        customerId: customer?.id,
        note,
        discount: totalInvoiceDiscount,
        couponCode: coupon && couponInfo?.applies ? coupon.code : undefined,
        parentSaleId: resolveParentSaleId(cart, originalInvoiceId),
        items: cart.map(i => ({
          variantId: i.variant.id,
          qty: i.qty,
          unitPrice: i.price,
          discount: i.discountType === 'FIXED' ? i.discount : (i.price * i.discount) / 100,
          taxRate: i.taxRate,
          hsCode: i.hsCode,
        })),
        payments: paymentEntries,
      };

      // Snapshot cart data for print & FBR before clearing
      const cartSnapshot = cart.map(i => ({ ...i }));
      const snapshotCustomer = customer;
      const snapshotSubtotal = subtotal;
      const snapshotItemDiscountTotal = itemDiscountTotal;
      const snapshotTaxTotal = taxTotal;
      const snapshotGrandTotal = grandTotal;
      const snapshotPaidTotal = paidTotal;
      const snapshotChange = change;
      const snapshotInvoiceDiscount = invoiceDiscount;
      const snapshotCoupon =
        coupon && couponInfo?.applies
          ? {
              code: coupon.code,
              discount: couponDiscount,
              prize: isLuckyDrawOnly(coupon) ? coupon.description ?? undefined : undefined,
              entries: luckyDrawEntries(couponInfo?.billNet ?? 0, coupon.minPurchaseAmount),
            }
          : null;

      const sale = await saleService.create(salePayload);

      const paymentsList = accounts
        .filter(a => (parseFloat(accountAmounts[a.id] || '0') || 0) > 0)
        .map(a => ({
          name: a.name,
          amount: parseFloat(accountAmounts[a.id]) || 0,
        }));

      // Build print data immediately (FBR ID added later if available)
      const printData: SaleInvoiceData = {
        sale: {
          ...sale,
          user: sale.user || (user ? ({ id: user.id, name: user.name, role: user.role } as any) : undefined),
        },
        cashier: user?.name || (sale as any).cashierName || (sale as any).user?.name,
        items: cartSnapshot.map(i => ({
          name: i.variant.product?.name ?? i.variant.name,
          nameUrdu: i.variant.product?.nameUrdu,
          qty: i.qty,
          price: i.price,
          discount: computeLine(i).discAmt,
          total: computeLine(i).lineTotal,
        })).concat(
          // The free item a gift coupon added on the server.
          snapshotCoupon && coupon?.giftVariantId
            ? [{ name: `GIFT - ${coupon.giftName ?? 'item'}`, nameUrdu: `تحفہ - ${coupon.giftName ?? ''}`, qty: coupon.giftQty ?? 1, price: 0, discount: 0, total: 0 }]
            : [],
        ),
        customer: snapshotCustomer ?? null,
        subtotal: snapshotSubtotal,
        discountAmount: snapshotItemDiscountTotal + snapshotInvoiceDiscount,
        taxAmount: snapshotTaxTotal,
        grandTotal: snapshotGrandTotal,
        paidAmount: snapshotPaidTotal,
        changeAmount: Math.max(0, snapshotChange),
        payments: paymentsList.length > 0 ? paymentsList : undefined,
        coupon: snapshotCoupon,
        loyalty: sale.loyalty,
      };

      // Clear cart immediately so user can start next sale
      clearCart();
      showToast('success', `Sale #${sale.id} saved!`);

      // Pop the cash drawer as soon as the sale is saved — independent of
      // whether the cashier then prints. Never blocks or fails the sale.
      const thermalCfg = loadThermalConfig();
      if (shouldOpenDrawerForSale(thermalCfg, paymentEntries)) {
        openCashDrawer(thermalCfg).catch(err => {
          console.error('[cash drawer]', err);
          showToast('error', err instanceof Error ? err.message : 'Could not open cash drawer');
        });
      }

      // FBR: fire-and-forget — don't block the UI
      if (fbrService.isEnabled() && !isReturnCart) {
        const fbrPromise = (async () => {
          try {
            const saleVal = cartSnapshot.reduce((a, i) => {
              const { afterDisc, taxAmt } = computeLine(i);
              return a + (i.taxMethod === 'INCLUSIVE' ? afterDisc - taxAmt : afterDisc);
            }, 0);
            const taxAmt = cartSnapshot.reduce((a, i) => a + computeLine(i).taxAmt, 0);
            const discAmt = cartSnapshot.reduce((a, i) => a + computeLine(i).discAmt, 0) + snapshotInvoiceDiscount + (snapshotCoupon?.discount ?? 0);
            const totalQty = cartSnapshot.reduce((a, i) => a + i.qty, 0);
            const hasBankPayment = paymentEntries.some(p => p.accountId == 2);
            const fbrResponse = await fbrService.generateInvoice({
              InvoiceNumber: '',
              POSID: fbrService.getConfig().posId,
              USIN: String(sale.id),
              DateTime: new Date(sale.createdAt).toISOString().replace('T', ' ').slice(0, 19),
              SaleValue: saleVal,
              BuyerNTN: snapshotCustomer?.ntn ?? undefined,
              BuyerCNIC: snapshotCustomer?.cnic ?? undefined,
              BuyerName: snapshotCustomer?.name,
              TotalSaleValue: saleVal,
              TotalQuantity: totalQty,
              TotalTaxCharged: taxAmt,
              Discount: discAmt,
              FurtherTax: 0,
              TotalBillAmount: saleVal + taxAmt,
              PaymentMode: hasBankPayment ? FBRPaymentMode.CARD : FBRPaymentMode.CASH,
              InvoiceType: FBRInvoiceType.NEW,
              Items: cartSnapshot.map(i => {
                const lc = computeLine(i);
                const itemSaleVal = i.taxMethod === 'INCLUSIVE' ? lc.afterDisc - lc.taxAmt : lc.afterDisc;
                return {
                  ItemCode: i.variant.barcode ?? String(i.variant.id),
                  ItemName: i.variant.product?.name ?? i.variant.name,
                  Quantity: i.qty,
                  PCTCode: i.hsCode ? i.hsCode.replace(/\./g, '') : '00000000',
                  TaxRate: i.taxRate,
                  TaxCharged: lc.taxAmt,
                  TotalAmount: lc.lineTotal,
                  SaleValue: itemSaleVal,
                  InvoiceType: FBRInvoiceType.NEW,
                  Discount: lc.discAmt,
                };
              }),
            });

            const fbrInvoiceId = fbrResponse.InvoiceNumber;
            if (fbrInvoiceId) {
              // Persist FBR invoice number to the sale record
              saleService
                .updateTaxInvoice(sale.id, fbrInvoiceId)
                .catch(err => console.error('[FBR save taxInvoiceId]', err));
              // Update print data with FBR info
              printData.fbrInvoiceId = fbrInvoiceId;
              printData.fbrQrUrl = `${encodeURIComponent(
                fbrInvoiceId
              )}`;
              setPendingPrintData(prev => (prev ? { ...prev, fbrInvoiceId, fbrQrUrl: printData.fbrQrUrl } : prev));
            }
          } catch (e: unknown) {
            console.error('[FBR submit]', e);
            showToast('error', `FBR error: ${parseError(e, 'Failed to report to FBR')}`);
          }
        })();
        // Wait briefly for FBR (up to 3s) before showing print dialog
        await Promise.race([fbrPromise, new Promise(r => setTimeout(r, 3000))]);
      }

      setPendingPrintData(printData);
      setShowPrintDialog(true);
    } catch (e: unknown) {
      console.error('[submit sale]', e);
      showToast('error', parseError(e, 'Failed to save sale'));
      // A coupon used up at another till meanwhile is refused: reload what is left.
      setCouponsVersion(v => v + 1);
    } finally {
      setSaving(false);
    }
  }, [
    cart,
    customer,
    accounts,
    accountAmounts,
    grandTotal,
    paidTotal,
    invoiceDiscount,
    note,
    showToast,
    clearCart,
    subtotal,
    itemDiscountTotal,
    taxTotal,
    change,
    isReturnCart,
    refundDue,
    originalInvoiceId,
    allowPriceChange,
    maxDiscountPercent,
    exemptFromLimits,
    user,
    billAllowance,
    coupon,
    couponDiscount,
    couponInfo,
    totalInvoiceDiscount,
  ]);

  holdSaleRef.current = holdSale;
  submitRef.current = submit;
  clearCartRef.current = clearCart;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (showProductModal || showHeldModal || showNewCustomer || showProfitModal) return;
      switch (e.key) {
        case 'F2':
          e.preventDefault();
          barcodeRef.current?.focus();
          barcodeRef.current?.select();
          break;
        case 'F3':
          e.preventDefault();
          lastQtyRef.current?.focus();
          lastQtyRef.current?.select();
          break;
        case 'F5':
          e.preventDefault();
          setShowProductModal(true);
          break;
        case 'F6':
          e.preventDefault();
          firstAccountRef.current?.focus();
          firstAccountRef.current?.select();
          break;
        case 'F7':
          e.preventDefault();
          submitRef.current();
          break;
        case 'F8':
          e.preventDefault();
          holdSaleRef.current();
          break;
        case 'F9':
          e.preventDefault();
          setShowHeldModal(true);
          break;
        case 'F10':
          e.preventDefault();
          customerInputRef.current?.focus();
          break;
        case 'F11':
          e.preventDefault();
          if (canCreateCustomer) setShowNewCustomer(true);
          break;
        case 'F12':
          e.preventDefault();
          clearCartRef.current();
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showProductModal, showHeldModal, showNewCustomer, showProfitModal, canCreateCustomer]);

  return {
    cart,
    addToCart,
    customer,
    setCustomer,
    selectCustomer,
    rateConfirm,
    setRateConfirm,
    applyCustomerRates,
    note,
    setNote,
    invoiceDiscount,
    setInvoiceDiscount,
    barcode,
    setBarcode,
    barcodeLoading,
    barcodeError,
    setBarcodeError,
    handleBarcodeEnter,
    accounts,
    accountAmounts,
    setAccountAmounts,
    showProductModal,
    setShowProductModal,
    showHeldModal,
    setShowHeldModal,
    showProfitModal,
    setShowProfitModal,
    saving,
    toast,
    setToast,
    showNewCustomer,
    setShowNewCustomer,
    showPrintDialog,
    setShowPrintDialog,
    pendingPrintData,
    setPendingPrintData,
    returnMode,
    setReturnMode,
    originalInvoiceId,
    setOriginalInvoiceId,
    hasReturnLines,
    allowPriceChange,
    allowDiscountTypeSwitch,
    allowCartProfitView,
    maxDiscountPercent,
    maxInvoiceDiscount,
    billPromotion,
    promotions,
    coupon,
    couponDiscount,
    couponShortBy: couponInfo?.shortBy ?? 0,
    couponsSkipped: skippedCouponIds.length > 0,
    removeCoupon,
    restoreCoupons,
    exemptFromLimits,
    cartProfitInfo,
    barcodeRef,
    customerInputRef,
    firstAccountRef,
    lastQtyRef,
    subtotal,
    itemDiscountTotal,
    taxTotal,
    grandTotal,
    isReturnCart,
    refundDue,
    paidTotal,
    change,
    updateQty,
    updateField,
    removeItem,
    changeVariant,
    changePriceType,
    toggleDiscountType,
    clearCart,
    holdSale,
    loadHeldSale,
    submit,
  };
}
