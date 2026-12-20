import { CURRENCIES } from '../types';
import type { LedgerState } from '../types';

const STORAGE_KEY = 'daftari-ledger:v1';

export const defaultState = (): LedgerState => ({
  aliases: {},
  settings: {
    currency: 'SAR',
    monthlyIncome: 0,
    dailyBudget: 300,
    investmentTarget: 500,
    savingsTarget: 200,
    charityTarget: 50,
    reviewThreshold: 50,
  },
  transactions: [],
  debtEntries: [],
  monthlyEntries: [],
  obligations: [],
});

export function loadState(): LedgerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<LedgerState>;
    const fallback = defaultState();
    const settings = { ...fallback.settings, ...parsed.settings };
    if (!CURRENCIES.includes(settings.currency)) settings.currency = 'SAR';
    const aliases: Record<string, string> = {};
    if (parsed.aliases && typeof parsed.aliases === 'object') {
      for (const [key, value] of Object.entries(parsed.aliases)) {
        if (typeof value === 'string' && value.trim()) aliases[key] = value;
      }
    }
    return {
      aliases,
      settings,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      debtEntries: Array.isArray(parsed.debtEntries) ? parsed.debtEntries : [],
      monthlyEntries: Array.isArray(parsed.monthlyEntries)
        ? parsed.monthlyEntries
        : [],
      obligations: Array.isArray(parsed.obligations) ? parsed.obligations : [],
    };
  } catch {
    return defaultState();
  }
}

export function saveState(state: LedgerState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/** Fictional sample data so a first-time visitor can explore the app. */
export function demoState(): LedgerState {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
  const state = defaultState();
  state.settings.monthlyIncome = 3000;
  state.transactions = [
    {
      id: newId(),
      date: day(2),
      title: 'قهوة',
      amount: 18,
      kind: 'daily',
      category: 'مقاهي',
      note: '',
      status: 'confirmed',
    },
    {
      id: newId(),
      date: day(3),
      title: 'عشاء مشترك',
      amount: 60,
      kind: 'daily',
      category: 'مطاعم',
      note: 'نصفها على صديق',
      status: 'confirmed',
      splitPerson: 'صديق',
      splitAmount: 30,
    },
    {
      id: newId(),
      date: day(4),
      title: 'بنزين',
      amount: 90,
      kind: 'obligation',
      category: 'سيارة',
      note: '',
      status: 'confirmed',
    },
    {
      id: newId(),
      date: day(5),
      title: 'عملية بانتظار التصنيف',
      amount: 120,
      kind: 'daily',
      category: '',
      note: '',
      status: 'review',
    },
  ];
  state.monthlyEntries = [
    { id: newId(), month, type: 'investment', amount: 500, note: '' },
    { id: newId(), month, type: 'savings', amount: 200, note: '' },
    { id: newId(), month, type: 'charity', amount: 50, note: '' },
  ];
  state.obligations = [
    {
      id: newId(),
      name: 'اشتراك إنترنت',
      amount: 115,
      dueDay: 10,
      note: '',
      active: true,
    },
  ];
  return state;
}
