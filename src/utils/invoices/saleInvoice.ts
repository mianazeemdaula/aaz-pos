/**
 * Sale Invoice Generator for Thermal Printer
 *
 * Direct Tauri / Rust Pipeline:
 * Tauri / Rust -> Skia -> HarfBuzz text shaping -> Urdu font -> 203 DPI raster -> 1-bit conversion -> ESC/POS
 */
import type { Sale, Customer, SaleLoyalty } from '../../types/pos';
import {
    loadThermalConfig,
    printThermalInvoice,
    previewThermalInvoice,
    type ThermalInvoiceData,
} from '../thermalPrinter';
import { apiClient } from '../../services/api';
import { API_ENDPOINTS } from '../../config/api';
import { formatInvoiceNumber } from './invoiceNumber';
import { FBR_LOGO_BASE64 } from './fbrLogo';
import { luckyDrawSlips } from '../coupons';
import { parseInvoiceQrs } from './invoiceQr';
import { loyaltyLines } from '../loyalty';

export interface SaleInvoiceData {
    sale: Sale;
    items: { name: string; nameUrdu?: string | null; qty: number; price: number; discount: number; total: number }[];
    customer?: Customer | null;
    subtotal: number;
    discountAmount: number;
    taxAmount: number;
    grandTotal: number;
    paidAmount: number;
    changeAmount: number;
    payments?: { name: string; amount: number }[];
    cashier?: string;
    isDuplicate?: boolean;
    fbrInvoiceId?: string | null;
    fbrQrUrl?: string | null;
    /** Coupon on this bill; `discountAmount` excludes it. `entries` = lucky-draw entries earned. */
    coupon?: { code: string; discount: number; entries?: number; prize?: string } | null;
    /** Loyalty earned on this sale: printed under the invoice note */
    loyalty?: SaleLoyalty | null;
}


// Cache logo base64 in memory
let _cachedLogoBase64: string | null | undefined = undefined;

export async function fetchLogoBase64(): Promise<string | undefined> {
    if (_cachedLogoBase64 !== undefined) return _cachedLogoBase64 ?? undefined;
    try {
        const res = await apiClient.get<{ base64: string }>(API_ENDPOINTS.settings.logo);
        _cachedLogoBase64 = res.base64 ?? null;
    } catch {
        _cachedLogoBase64 = null;
    }
    return _cachedLogoBase64 ?? undefined;
}

export function invalidateLogoCache(): void {
    _cachedLogoBase64 = undefined;
}

const joinLines = (...parts: (string | undefined)[]) => parts.filter(Boolean).join('\n') || undefined;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

async function resolveCustomerBalances(data: SaleInvoiceData): Promise<SaleInvoiceData> {
    const c = data.customer;
    if (!c) return data;
    if (c.previousBalance !== undefined && c.newBalance !== undefined) return data;

    const dueOnThisBill = round2(data.grandTotal - data.paidAmount);

    let newBalance = c.newBalance;
    if (newBalance === undefined) {
        try {
            const fresh = await apiClient.get<Customer>(API_ENDPOINTS.customers.detail(c.id));
            newBalance = fresh.balance;
        } catch (e) {
            console.warn('[SaleInvoice] Could not fetch customer balance, using snapshot', e);
            newBalance = round2((c.balance ?? 0) + dueOnThisBill);
        }
    }

    const previousBalance = c.previousBalance ?? round2(newBalance - dueOnThisBill);

    return { ...data, customer: { ...c, previousBalance, newBalance } };
}

/**
 * Builds the unified ThermalInvoiceData structure for the Rust engine
 */
export async function buildSaleThermalInvoice(input: SaleInvoiceData): Promise<ThermalInvoiceData> {
    return (await buildSaleInvoiceAndSettings(input)).invoice;
}

async function buildSaleInvoiceAndSettings(
    input: SaleInvoiceData,
): Promise<{ invoice: ThermalInvoiceData; company: Record<string, any> }> {
    const data = await resolveCustomerBalances(input);
    const config = loadThermalConfig();

    let dbCompany: Record<string, any> = {};
    try {
        dbCompany = await apiClient.get<Record<string, any>>(API_ENDPOINTS.settings.get);
    } catch (e) {
        console.warn('[SaleInvoice] Failed to fetch company settings from DB', e);
    }

    const urdu = dbCompany.invoiceLanguage === 'ur';
    const logoBase64 = await fetchLogoBase64();
    const fbrId = data.fbrInvoiceId || data.sale.taxInvoiceId;
    const dateStr = data.sale.createdAt
        ? new Date(data.sale.createdAt).toLocaleString('en-PK', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        })
        : new Date().toLocaleString('en-PK');

    const invoice: ThermalInvoiceData = {
        business_name: dbCompany.businessName || config.businessName || 'Aazify POS',
        business_address: dbCompany.address || config.businessAddress || undefined,
        business_phone: dbCompany.phone || config.businessPhone || undefined,
        business_ntn: dbCompany.ntn || config.businessNTN || undefined,
        business_strn: dbCompany.strn || undefined,
        title: data.sale.totalAmount < 0
            ? (urdu ? 'واپسی بل' : 'SALE RETURN')
            : (urdu ? 'بل برائے فروخت' : 'SALE INVOICE'),
        invoice_no: formatInvoiceNumber(data.sale),
        date_time: dateStr,
        cashier: data.cashier || (data.sale as any).cashierName || (data.sale as any).user?.name || undefined,
        customer_name: data.customer?.name || undefined,
        customer_phone: data.customer?.phone || undefined,
        customer_previous_balance: data.customer?.previousBalance,
        customer_new_balance: data.customer?.newBalance,
        is_duplicate: !!data.isDuplicate,
        show_discount: true,
        items: data.items.map(item => ({
            // Urdu invoice falls back to the English name when a product has no Urdu name
            name: (urdu && item.nameUrdu?.trim()) || item.name,
            qty: item.qty,
            price: item.price,
            discount: item.discount,
            total: item.total,
        })),
        payments: (() => {
            if (data.payments && data.payments.length > 0) {
                return data.payments.filter(p => p.amount > 0);
            }
            if (data.sale.payments && data.sale.payments.length > 0) {
                return data.sale.payments
                    .filter(p => p.amount > 0)
                    .map(p => ({
                        name: p.account?.name || p.method || 'Cash',
                        amount: p.amount,
                    }));
            }
            return undefined;
        })(),
        subtotal: data.subtotal,
        // The invoice keeps its own layout: the coupon is part of its Discount line; its details print on the slips after it.
        discount_amount: data.discountAmount + (data.coupon?.discount ?? 0),
        tax_amount: data.taxAmount,
        grand_total: data.grandTotal,
        paid_amount: data.paidAmount,
        change_amount: data.changeAmount,
        fbr_invoice_id: fbrId ? fbrId.toString() : undefined,
        qr_data: fbrId ? fbrId.toString() : (data.fbrQrUrl || undefined),
        fbr_logo_base64: fbrId ? FBR_LOGO_BASE64 : undefined,
        notes: urdu ? undefined : joinLines(dbCompany.invoiceNote, loyaltyLines(data.loyalty)),
        notes_urdu: urdu ? joinLines(dbCompany.invoiceNoteUrdu, loyaltyLines(data.loyalty, 'ur')) : undefined,
        lang: urdu ? 'ur' : 'en',
        coupon_code: data.coupon?.code,
        coupon_discount: data.coupon?.discount,
        coupon_prize: data.coupon?.prize,
        customer_address: data.customer?.address || undefined,
        extra_qrs: parseInvoiceQrs(dbCompany.invoiceQrCodes).filter(q => q.enabled).map(({ label, data }) => ({ label, data })),
        logo_base64: logoBase64,
    };
    return { invoice, company: dbCompany };
}


/**
 * Print sale invoice via the Tauri / Rust 203 DPI Skia + HarfBuzz engine
 */
export async function printSaleInvoice(input: SaleInvoiceData): Promise<boolean> {
    const { invoice, company } = await buildSaleInvoiceAndSettings(input);
    const jobs = [invoice, ...luckyDrawSlips(invoice, input, company)];
    const config = loadThermalConfig();
    // Without a cut the slips come out as one strip, cut once at the end.
    const cutBetween = company.luckyDrawCut !== false;
    for (let i = 0; i < jobs.length; i++) {
        const last = i === jobs.length - 1;
        await printThermalInvoice(jobs[i], last || cutBetween ? config : { ...config, cutPaper: false, feedLines: 0 });
    }
    return true;
}

/**
 * Renders the invoice to PNG base64 via the Rust Skia engine
 */
export async function renderSaleInvoicePng(input: SaleInvoiceData): Promise<{ base64: string; widthPx: number }> {
    const thermalInvoice = await buildSaleThermalInvoice(input);
    const config = loadThermalConfig();
    const widthPx = config.paperSize === 'Mm58' ? 384 : 576;
    const base64 = await previewThermalInvoice(thermalInvoice, config);
    return { base64, widthPx };
}
