import { describe, it, expect } from 'vitest';
import { loyaltyLines } from '../loyalty';

describe('loyaltyLines', () => {
  it('prints the earned reward and the progress', () => {
    expect(loyaltyLines({
      reward: { code: 'LOY-4-1', description: 'Loyalty reward: 10% off', endDate: '2027-01-17T00:00:00.000Z' },
      progressText: '5 more visits for 10% off',
    })).toBe('Reward earned: 10% off - code LOY-4-1, valid till 17/01/2027\nLoyalty: 5 more visits for 10% off');
  });

  it('prints progress alone, and nothing without loyalty', () => {
    expect(loyaltyLines({ reward: null, progressText: '2 more visits for 10% off' })).toBe('Loyalty: 2 more visits for 10% off');
    expect(loyaltyLines(null)).toBeUndefined();
  });

  it('words an Urdu receipt in Urdu', () => {
    const next = { mode: 'VISITS' as const, toNext: 5, rewardType: 'PERCENTAGE' as const, rewardValue: 10, giftQty: 1 };
    expect(loyaltyLines({
      reward: { code: 'LOY-4-1', description: 'Loyalty reward: 10% off', endDate: '2027-01-17T00:00:00.000Z' },
      progressText: '5 more visits for 10% off', next,
    }, 'ur')).toBe('انعام: 10% رعایت - کوڈ LOY-4-1، 17/01/2027 تک کارآمد\nلائلٹی: مزید 5 خریداریوں پر 10% رعایت');
    expect(loyaltyLines({ reward: null, progressText: '', next: { ...next, mode: 'SPEND', toNext: 1500, rewardType: 'GIFT', giftName: 'Mug', giftQty: 2 } }, 'ur'))
      .toBe('لائلٹی: مزید 1,500 روپے کی خریداری پر مفت Mug x2');
  });

  it('falls back to English on an Urdu receipt without progress data', () => {
    expect(loyaltyLines({ reward: null, progressText: '2 more visits for 10% off' }, 'ur')).toBe('Loyalty: 2 more visits for 10% off');
  });
});
