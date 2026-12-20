import { describe, expect, it } from 'vitest';
import {
  aliasKey,
  debtBalances,
  displayTitle,
  monthTotals,
  ownerAmount,
  parseBankMessage,
  transactionsToCsv,
} from './ledger';
import type { LedgerState, Transaction } from '../types';

const tx = (partial: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(),
  date: '2026-01-10',
  title: 'Test',
  amount: 0,
  kind: 'daily',
  category: '',
  note: '',
  status: 'confirmed',
  ...partial,
});

const emptyState = (): LedgerState => ({
  aliases: {},
  settings: {
    currency: 'SAR',
    monthlyIncome: 0,
    dailyBudget: 300,
    investmentTarget: 0,
    savingsTarget: 0,
    charityTarget: 0,
    reviewThreshold: 50,
  },
  transactions: [],
  debtEntries: [],
  monthlyEntries: [],
  obligations: [],
});

describe('ownerAmount and monthTotals', () => {
  it('counts only the owner share of a split payment', () => {
    const shared = tx({ amount: 60, splitPerson: 'صديق', splitAmount: 30 });
    expect(ownerAmount(shared)).toBe(30);
  });

  it('excludes review items and internal transfers from spending', () => {
    const totals = monthTotals(
      [
        tx({ amount: 40 }),
        tx({ amount: 25, kind: 'obligation' }),
        tx({ amount: 100, kind: 'internal' }),
        tx({ amount: 80, status: 'review' }),
        tx({ amount: 999, date: '2026-02-01' }),
      ],
      '2026-01',
    );
    expect(totals).toMatchObject({
      daily: 40,
      obligations: 25,
      internal: 100,
      reviewCount: 1,
      reviewAmount: 80,
    });
  });
});

describe('debtBalances', () => {
  it('combines split payments, debt transactions and repayments', () => {
    const state = emptyState();
    state.transactions = [
      tx({ amount: 60, splitPerson: 'أحمد', splitAmount: 30 }),
      tx({ amount: 50, kind: 'debt', splitPerson: 'أحمد' }),
    ];
    state.debtEntries = [
      {
        id: '1',
        date: '2026-01-11',
        person: 'أحمد',
        group: '',
        amount: 20,
        type: 'repayment_received',
        note: '',
      },
    ];
    expect(debtBalances(state)).toEqual([{ person: 'أحمد', balance: 60 }]);
  });
});

describe('parseBankMessage', () => {
  it('extracts amount and merchant and flags large spends for review', () => {
    const parsed = parseBankMessage('خصم مبلغ 75.50 ر.س لدى مقهى الحي', 50);
    expect(parsed).toMatchObject({
      amount: 75.5,
      title: 'مقهى الحي',
      kind: 'daily',
      needsReview: true,
    });
  });

  it('classifies petrol as an obligation outside the daily budget', () => {
    const parsed = parseBankMessage('شراء بمبلغ 90 ريال لدى محطة وقود', 50);
    expect(parsed.kind).toBe('obligation');
    expect(parsed.needsReview).toBe(false);
  });
});

describe('transactionsToCsv', () => {
  it('escapes quotes in text fields', () => {
    const csv = transactionsToCsv([tx({ amount: 10, title: 'a "quoted" shop' })]);
    expect(csv).toContain('"a ""quoted"" shop"');
  });
});

describe('merchant aliases', () => {
  it('shows the permanent alias instead of the original name, case-insensitively', () => {
    const aliases = { [aliasKey('Abdullah Laheq')]: 'محل ملك البطاطس' };
    expect(displayTitle(tx({ title: 'Abdullah Laheq' }), aliases)).toBe('محل ملك البطاطس');
    expect(displayTitle(tx({ title: 'abdullah laheq ' }), aliases)).toBe('محل ملك البطاطس');
    expect(displayTitle(tx({ title: 'Other Shop' }), aliases)).toBe('Other Shop');
  });
});
