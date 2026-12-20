import type { LoyaltyNext, SaleLoyalty } from '../types/pos';

const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB');
const num = (n: number) => n.toLocaleString('en-PK');

/** "10% رعایت", "200 روپے رعایت", "مفت Mug x2" */
function urduReward(n: LoyaltyNext): string {
    if (n.rewardType === 'GIFT') return `مفت ${n.giftName ?? 'تحفہ'}${n.giftQty > 1 ? ` x${n.giftQty}` : ''}`;
    return n.rewardType === 'PERCENTAGE' ? `${n.rewardValue}% رعایت` : `${num(n.rewardValue)} روپے رعایت`;
}

/** "مزید 2 خریداریوں پر" / "مزید 1,500 روپے کی خریداری پر" */
function urduToNext(n: LoyaltyNext): string {
    return n.mode === 'VISITS' ? `مزید ${n.toNext} خریداریوں پر` : `مزید ${num(n.toNext)} روپے کی خریداری پر`;
}

/**
 * Loyalty lines under the receipt note: the reward this sale earned, then the
 * progress to the next one. Urdu receipts get Urdu wording when the server sent
 * the progress as data; older responses fall back to the English text.
 */
export function loyaltyLines(l: SaleLoyalty | null | undefined, lang: 'en' | 'ur' = 'en'): string | undefined {
    if (!l) return undefined;
    const lines: string[] = [];
    if (lang === 'ur' && l.next) {
        if (l.reward) lines.push(`انعام: ${urduReward(l.next)} - کوڈ ${l.reward.code}، ${date(l.reward.endDate)} تک کارآمد`);
        lines.push(`لائلٹی: ${urduToNext(l.next)} ${urduReward(l.next)}`);
        return lines.join('\n');
    }
    if (l.reward) {
        const what = (l.reward.description ?? '').replace(/^Loyalty reward:\s*/, '') || 'a reward';
        lines.push(`Reward earned: ${what} - code ${l.reward.code}, valid till ${date(l.reward.endDate)}`);
    }
    if (l.progressText) lines.push(`Loyalty: ${l.progressText}`);
    return lines.join('\n') || undefined;
}
