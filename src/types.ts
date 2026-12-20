export type TransactionKind = 'daily' | 'obligation' | 'internal' | 'debt';
export type TransactionStatus = 'confirmed' | 'review';
export type MonthlyEntryType = 'investment' | 'savings' | 'charity';
export type DebtEntryType =
  | 'lent'
  | 'borrowed'
  | 'repayment_received'
  | 'repayment_made';

export type Currency = 'SAR' | 'USD' | 'EUR' | 'AED' | 'KWD' | 'QAR' | 'EGP';

export const CURRENCIES: Currency[] = ['SAR', 'USD', 'EUR', 'AED', 'KWD', 'QAR', 'EGP'];

export interface Settings {
  currency: Currency;
  monthlyIncome: number;
  dailyBudget: number;
  investmentTarget: number;
  savingsTarget: number;
  charityTarget: number;
  reviewThreshold: number;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  amount: number;
  kind: TransactionKind;
  category: string;
  note: string;
  status: TransactionStatus;
  /** For a shared payment: the part another person owes. For kind="debt": the person who owes the full amount. */
  splitPerson?: string;
  splitAmount?: number;
}

export interface DebtEntry {
  id: string;
  date: string;
  person: string;
  group: string;
  amount: number;
  type: DebtEntryType;
  note: string;
}

export interface MonthlyEntry {
  id: string;
  month: string; // YYYY-MM
  type: MonthlyEntryType;
  amount: number;
  note: string;
}

export interface Obligation {
  id: string;
  name: string;
  amount: number;
  dueDay: number | null;
  note: string;
  active: boolean;
}

export interface LedgerState {
  /** Permanent display aliases keyed by the original merchant/payee name (lowercased). */
  aliases: Record<string, string>;
  settings: Settings;
  transactions: Transaction[];
  debtEntries: DebtEntry[];
  monthlyEntries: MonthlyEntry[];
  obligations: Obligation[];
}
