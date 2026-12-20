import type {
  DebtEntry,
  LedgerState,
  MonthlyEntryType,
  Transaction,
  TransactionKind,
} from '../types';

export const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const monthOf = (date: string): string => date.slice(0, 7);

/** Normalized key for a merchant/payee alias, so casing/spacing differences still match. */
export const aliasKey = (name: string): string => name.trim().toLowerCase();

/** The name to show for a transaction: its permanent alias if one is saved, else the original. */
export function displayTitle(
  tx: Pick<Transaction, 'title'>,
  aliases: Record<string, string>,
): string {
  return aliases[aliasKey(tx.title)] ?? tx.title;
}

/** The part of a transaction that counts on the owner (after removing a shared/debt part). */
export function ownerAmount(tx: Transaction): number {
  if (tx.kind === 'debt' || tx.kind === 'internal') return 0;
  const split = Math.min(Math.max(tx.splitAmount ?? 0, 0), tx.amount);
  return roundMoney(tx.amount - split);
}

export interface MonthTotals {
  daily: number;
  obligations: number;
  internal: number;
  debtPaidForOthers: number;
  reviewCount: number;
  reviewAmount: number;
}

export function monthTotals(
  transactions: Transaction[],
  month: string,
): MonthTotals {
  const totals: MonthTotals = {
    daily: 0,
    obligations: 0,
    internal: 0,
    debtPaidForOthers: 0,
    reviewCount: 0,
    reviewAmount: 0,
  };

  for (const tx of transactions) {
    if (monthOf(tx.date) !== month) continue;
    if (tx.status === 'review') {
      totals.reviewCount += 1;
      totals.reviewAmount += tx.amount;
      continue;
    }
    if (tx.kind === 'daily') totals.daily += ownerAmount(tx);
    if (tx.kind === 'obligation') totals.obligations += ownerAmount(tx);
    if (tx.kind === 'internal') totals.internal += tx.amount;
    if (tx.kind === 'debt') totals.debtPaidForOthers += tx.amount;
  }

  return {
    ...totals,
    daily: roundMoney(totals.daily),
    obligations: roundMoney(totals.obligations),
    internal: roundMoney(totals.internal),
    debtPaidForOthers: roundMoney(totals.debtPaidForOthers),
    reviewAmount: roundMoney(totals.reviewAmount),
  };
}

export function monthlyEntryTotal(
  state: LedgerState,
  type: MonthlyEntryType,
  month?: string,
): number {
  return roundMoney(
    state.monthlyEntries
      .filter((entry) => entry.type === type && (!month || entry.month === month))
      .reduce((sum, entry) => sum + entry.amount, 0),
  );
}

export interface DebtBalance {
  person: string;
  /** Positive: they owe the owner. Negative: the owner owes them. */
  balance: number;
}

export function debtBalances(state: LedgerState): DebtBalance[] {
  const balances = new Map<string, number>();
  const add = (person: string | undefined, amount: number) => {
    const name = person?.trim();
    if (!name || amount === 0) return;
    balances.set(name, roundMoney((balances.get(name) ?? 0) + amount));
  };

  for (const tx of state.transactions) {
    if (tx.status !== 'confirmed') continue;
    if (tx.kind === 'debt') add(tx.splitPerson, tx.amount);
    else if (tx.splitAmount) add(tx.splitPerson, Math.min(tx.splitAmount, tx.amount));
  }

  const sign: Record<DebtEntry['type'], number> = {
    lent: 1,
    borrowed: -1,
    repayment_received: -1,
    repayment_made: 1,
  };
  for (const entry of state.debtEntries) {
    add(entry.person, sign[entry.type] * entry.amount);
  }

  return [...balances.entries()]
    .map(([person, balance]) => ({ person, balance }))
    .filter((item) => item.balance !== 0)
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
}

export interface ParsedBankMessage {
  amount: number | null;
  title: string;
  kind: TransactionKind;
  needsReview: boolean;
}

const PETROL_WORDS = ['بنزين', 'محطة', 'وقود', 'petrol', 'fuel', 'gas station'];
const TRANSFER_WORDS = ['تحويل', 'حوالة', 'transfer'];

function extractAmount(text: string): number | null {
  const normalized = text.replace(/,/g, '').replace(/[٠-٩]/g, (d) =>
    String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)),
  );
  const patterns = [
    /(?:مبلغ|بمبلغ|خصم|شراء|دفع)\D{0,20}?(\d+(?:\.\d{1,2})?)/i,
    /(\d+(?:\.\d{1,2})?)\s*(?:SAR|ر\.س|ريال)/i,
    /(?:SAR|ر\.س|ريال)\s*(\d+(?:\.\d{1,2})?)/i,
  ];
  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (match) return roundMoney(Number(match[1]));
  }
  return null;
}

function extractMerchant(text: string): string {
  const match = text.match(/(?:لدى|عند|من|إلى|الى)\s+([^\n،,.]{2,60})/);
  return match?.[1]?.trim() || 'عملية بنكية';
}

/**
 * Best-effort local parsing of a pasted bank SMS/notification.
 * Nothing leaves the browser; the user always reviews the result.
 */
export function parseBankMessage(
  text: string,
  reviewThreshold: number,
): ParsedBankMessage {
  const lower = text.toLowerCase();
  const amount = extractAmount(text);
  const isPetrol = PETROL_WORDS.some((word) => lower.includes(word));
  const isTransfer = TRANSFER_WORDS.some((word) => lower.includes(word));

  const kind: TransactionKind = isPetrol
    ? 'obligation'
    : isTransfer
      ? 'internal'
      : 'daily';

  return {
    amount,
    title: extractMerchant(text),
    kind,
    needsReview:
      isTransfer || (amount !== null && amount > reviewThreshold && !isPetrol),
  };
}

const csvCell = (value: string | number): string =>
  `"${String(value).replace(/"/g, '""')}"`;

export function transactionsToCsv(
  transactions: Transaction[],
  aliases: Record<string, string> = {},
): string {
  const header = [
    'date',
    'title',
    'display_title',
    'amount',
    'owner_amount',
    'kind',
    'category',
    'status',
    'split_person',
    'split_amount',
    'note',
  ];
  const rows = transactions.map((tx) =>
    [
      tx.date,
      tx.title,
      displayTitle(tx, aliases),
      tx.amount,
      ownerAmount(tx),
      tx.kind,
      tx.category,
      tx.status,
      tx.splitPerson ?? '',
      tx.splitAmount ?? '',
      tx.note,
    ]
      .map(csvCell)
      .join(','),
  );
  return [header.map(csvCell).join(','), ...rows].join('\n');
}
