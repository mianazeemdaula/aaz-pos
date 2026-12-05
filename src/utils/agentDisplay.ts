/**
 * Pure helpers for the Assistant screen: turn the agent's structured tool
 * results into display cards, and parse the small markdown subset the model
 * uses (headings, bullets, **bold**) without ever injecting HTML.
 */

export interface KpiCard {
    label: string;
    value: string;
    hint?: string;
}

export interface PoDraftCard {
    draftId: string;
    supplier: string;
    total: string;
    approvalId: string | null;
    approvalStatus: string;
    lines: { name: string; quantity: number; lineTotal: string }[];
}

export interface LowStockRow {
    name: string;
    stock: number;
    reorderLevel: number;
    recommendedOrderQty: number;
    supplier: string | null;
}

export interface AgentCards {
    kpis: KpiCard[];
    drafts: PoDraftCard[];
    lowStock: LowStockRow[];
    topProducts: { name: string; quantity: number; revenue: string }[];
}

const PERIOD_LABEL: Record<string, string> = {
    today: 'today',
    yesterday: 'yesterday',
    this_week: 'this week',
    last_7_days: 'last 7 days',
    this_month: 'this month',
    last_30_days: 'last 30 days',
};
const period = (p: unknown) => PERIOD_LABEL[String(p)] ?? String(p ?? '');

export function buildCards(results: { tool: string; ok: boolean; output: any }[]): AgentCards {
    const cards: AgentCards = { kpis: [], drafts: [], lowStock: [], topProducts: [] };
    for (const r of results) {
        if (!r.ok || !r.output) continue;
        const o = r.output;
        switch (r.tool) {
            case 'get_sales_summary':
                cards.kpis.push(
                    { label: `Net sales (${period(o.period)})`, value: o.netSales, hint: `${o.orderCount} orders` },
                    { label: 'Avg. order value', value: o.averageOrderValue },
                );
                if (Array.isArray(o.topProducts) && !cards.topProducts.length) cards.topProducts = o.topProducts;
                break;
            case 'get_profit_summary':
                cards.kpis.push({ label: `Gross profit (${period(o.period)})`, value: o.grossProfit, hint: `${o.grossMargin} margin` });
                break;
            case 'compare_sales_periods':
                cards.kpis.push({
                    label: `Sales ${period(o.current?.period)} vs ${period(o.previous?.period)}`,
                    value: o.netSalesChange,
                    hint: `${o.current?.netSales} vs ${o.previous?.netSales}`,
                });
                if (o.grossProfitChange)
                    cards.kpis.push({
                        label: `Profit ${period(o.current?.period)} vs ${period(o.previous?.period)}`,
                        value: o.grossProfitChange,
                        hint: `${o.current?.grossProfit} vs ${o.previous?.grossProfit}`,
                    });
                break;
            case 'get_low_stock_products':
                cards.kpis.push({ label: 'Low-stock products', value: `${o.count} items` });
                if (Array.isArray(o.products)) cards.lowStock = o.products;
                break;
            case 'create_purchase_order_drafts':
                if (Array.isArray(o.drafts) && o.drafts.length) {
                    cards.kpis.push({ label: 'Purchase order drafts', value: o.grandTotal, hint: `${o.drafts.length} supplier(s)` });
                    cards.drafts.push(...o.drafts);
                }
                break;
        }
    }
    // The same tool may run twice in one answer; keep the first card of each label.
    const seen = new Set<string>();
    cards.kpis = cards.kpis.filter((k) => k.value != null && !seen.has(k.label) && seen.add(k.label));
    return cards;
}

export type Inline = { text: string; bold: boolean };
export type Block =
    | { kind: 'heading'; parts: Inline[] }
    | { kind: 'bullet'; parts: Inline[] }
    | { kind: 'para'; parts: Inline[] }
    | { kind: 'rule' };

export function parseInline(text: string): Inline[] {
    const out: Inline[] = [];
    const re = /\*\*(.+?)\*\*/g;
    let last = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
        if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
        out.push({ text: m[1], bold: true });
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last), bold: false });
    // Single *emphasis* markers are dropped rather than shown as asterisks.
    return out.map((p) => ({ ...p, text: p.text.replace(/(^|\s)\*(\S[^*]*?)\*(?=\s|$|[.,;:!?)])/g, '$1$2') }));
}

export function parseReply(reply: string): Block[] {
    const blocks: Block[] = [];
    for (const raw of reply.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        if (/^(-{3,}|\*{3,})$/.test(line)) blocks.push({ kind: 'rule' });
        else if (/^#{1,6}\s+/.test(line)) blocks.push({ kind: 'heading', parts: parseInline(line.replace(/^#{1,6}\s+/, '')) });
        else if (/^([-*•]|\d+\.)\s+/.test(line)) blocks.push({ kind: 'bullet', parts: parseInline(line.replace(/^([-*•])\s+/, '')) });
        else blocks.push({ kind: 'para', parts: parseInline(line) });
    }
    return blocks;
}
