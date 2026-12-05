import { describe, expect, it } from 'vitest';
import { buildCards, parseInline, parseReply } from '../agentDisplay';

describe('buildCards', () => {
    it('turns tool results into KPI cards and drafts', () => {
        const cards = buildCards([
            { tool: 'get_sales_summary', ok: true, output: { period: 'today', netSales: 'Rs. 85,450', orderCount: 64, averageOrderValue: 'Rs. 1,335', topProducts: [{ name: 'Rice', quantity: 3, revenue: 'Rs. 5,550' }] } },
            { tool: 'get_profit_summary', ok: true, output: { period: 'today', grossProfit: 'Rs. 12,680', grossMargin: '14.8%' } },
            { tool: 'create_purchase_order_drafts', ok: true, output: { grandTotal: 'Rs. 24,500', drafts: [{ draftId: 'd1', supplier: 'A', total: 'Rs. 24,500', approvalId: 'a1', approvalStatus: 'pending', lines: [] }] } },
            { tool: 'get_low_stock_products', ok: false, output: { error: 'tool_failed' } },
        ]);
        expect(cards.kpis.map((k) => [k.label, k.value])).toEqual([
            ['Net sales (today)', 'Rs. 85,450'],
            ['Avg. order value', 'Rs. 1,335'],
            ['Gross profit (today)', 'Rs. 12,680'],
            ['Purchase order drafts', 'Rs. 24,500'],
        ]);
        expect(cards.drafts).toHaveLength(1);
        expect(cards.topProducts[0]?.name).toBe('Rice');
        expect(cards.lowStock).toEqual([]);
    });

    it('shows profit change when comparing periods', () => {
        const cards = buildCards([
            { tool: 'compare_sales_periods', ok: true, output: { current: { period: 'today', netSales: 'Rs. 2', grossProfit: 'Rs. 1' }, previous: { period: 'yesterday', netSales: 'Rs. 1', grossProfit: 'Rs. 1' }, netSalesChange: '+100.0%', grossProfitChange: '+0.0%' } },
        ]);
        expect(cards.kpis.map((k) => k.value)).toEqual(['+100.0%', '+0.0%']);
    });
});

describe('parseReply', () => {
    it('parses headings, bullets, rules and bold without HTML', () => {
        const blocks = parseReply('### **Sales**\n- **Net:** Rs. 5\n---\n1. First\n<script>x</script>');
        expect(blocks.map((b) => b.kind)).toEqual(['heading', 'bullet', 'rule', 'bullet', 'para']);
        expect(blocks[1]).toEqual({ kind: 'bullet', parts: [{ text: 'Net:', bold: true }, { text: ' Rs. 5', bold: false }] });
        expect(blocks[4]).toEqual({ kind: 'para', parts: [{ text: '<script>x</script>', bold: false }] });
    });

    it('drops single-asterisk emphasis markers', () => {
        expect(parseInline('*Note: drafts only.*').map((p) => p.text).join('')).toBe('Note: drafts only.');
    });
});
