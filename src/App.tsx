import { useEffect, useMemo, useState } from 'react';
import type {
  DebtEntryType,
  LedgerState,
  MonthlyEntryType,
  Transaction,
  TransactionKind,
} from './types';
import {
  debtBalances,
  monthTotals,
  monthlyEntryTotal,
  ownerAmount,
  parseBankMessage,
  transactionsToCsv,
} from './lib/ledger';
import { defaultState, demoState, loadState, newId, saveState } from './lib/storage';

type Tab = 'overview' | 'transactions' | 'debts' | 'obligations' | 'goals' | 'settings';

const KIND_LABELS: Record<TransactionKind, string> = {
  daily: 'مصروفات يومية',
  obligation: 'التزامات',
  internal: 'تحويل داخلي',
  debt: 'دين على شخص',
};

const MONTHLY_LABELS: Record<MonthlyEntryType, string> = {
  investment: 'استثمار',
  savings: 'ادخار',
  charity: 'صدقة',
};

const DEBT_LABELS: Record<DebtEntryType, string> = {
  lent: 'أقرضته / دفعت عنه',
  borrowed: 'اقترضت منه',
  repayment_received: 'سدد لي',
  repayment_made: 'سددت له',
};

const Req = () => <span className="req">إجباري</span>;

const money = (value: number): string =>
  new Intl.NumberFormat('ar-SA-u-nu-latn', {
    style: 'currency',
    currency: 'SAR',
    maximumFractionDigits: 2,
  }).format(value);

const todayString = (): string => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
};

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function Donut({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 180 180" className="donut" role="img" aria-label="توزيع أقسام الدفتر">
        <circle cx="90" cy="90" r={radius} className="donut-track" />
        {total > 0 &&
          segments
            .filter((segment) => segment.value > 0)
            .map((segment) => {
              const length = (segment.value / total) * circumference;
              const circle = (
                <circle
                  key={segment.label}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="24"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 90 90)"
                />
              );
              offset += length;
              return circle;
            })}
        <text x="90" y="86" textAnchor="middle" className="donut-total">
          {money(total)}
        </text>
        <text x="90" y="108" textAnchor="middle" className="donut-caption">
          إجمالي الأقسام
        </text>
      </svg>
      <ul className="legend">
        {segments.map((segment) => (
          <li key={segment.label}>
            <span className="dot" style={{ background: segment.color }} />
            <span>{segment.label}</span>
            <strong>{money(segment.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Progress({ label, value, target }: { label: string; value: number; target: number }) {
  const percent = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div className="progress-row">
      <div className="row-between">
        <span>{label}</span>
        <span>
          {money(value)} / {money(target)}
        </span>
      </div>
      <div className="progress" aria-hidden="true">
        <div style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

const emptyTxForm = () => ({
  date: todayString(),
  title: '',
  amount: '',
  kind: 'daily' as TransactionKind,
  category: '',
  note: '',
  splitPerson: '',
  splitAmount: '',
  needsReview: false,
});

export default function App() {
  const [state, setState] = useState<LedgerState>(loadState);
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(todayString().slice(0, 7));
  const [txForm, setTxForm] = useState(emptyTxForm);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [bankText, setBankText] = useState('');
  const [message, setMessage] = useState('');
  const [debtForm, setDebtForm] = useState({
    date: todayString(),
    person: '',
    group: '',
    amount: '',
    type: 'lent' as DebtEntryType,
    note: '',
  });
  const [monthlyForm, setMonthlyForm] = useState({
    month: todayString().slice(0, 7),
    type: 'investment' as MonthlyEntryType,
    amount: '',
    note: '',
  });
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [editingObligationId, setEditingObligationId] = useState<string | null>(null);
  const [editingMonthlyId, setEditingMonthlyId] = useState<string | null>(null);
  const [obligationForm, setObligationForm] = useState({
    name: '',
    amount: '',
    dueDay: '',
    note: '',
  });

  useEffect(() => saveState(state), [state]);

  const totals = useMemo(
    () => monthTotals(state.transactions, month),
    [state.transactions, month],
  );
  const balances = useMemo(() => debtBalances(state), [state]);
  const owedToMe = balances
    .filter((item) => item.balance > 0)
    .reduce((sum, item) => sum + item.balance, 0);
  const monthTransactions = state.transactions
    .filter((tx) => tx.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const reviewTransactions = monthTransactions.filter((tx) => tx.status === 'review');

  const remainingBudget = state.settings.dailyBudget - totals.daily;
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const isCurrentMonth = month === todayString().slice(0, 7);
  const remainingDays = isCurrentMonth
    ? daysInMonth - Number(todayString().slice(8, 10)) + 1
    : daysInMonth;
  const dailyAllowance = remainingDays > 0 ? remainingBudget / remainingDays : 0;

  const segments = [
    { label: 'مصروفات يومية', value: totals.daily, color: '#0f766e' },
    { label: 'التزامات', value: totals.obligations, color: '#2563eb' },
    {
      label: 'استثمار',
      value: monthlyEntryTotal(state, 'investment', month),
      color: '#7c3aed',
    },
    { label: 'ادخار', value: monthlyEntryTotal(state, 'savings', month), color: '#d97706' },
    { label: 'صدقة', value: monthlyEntryTotal(state, 'charity', month), color: '#db2777' },
    { label: 'ديون لي عند الناس', value: owedToMe, color: '#0891b2' },
  ];

  const submitTransaction = (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(txForm.amount);
    if (!(amount > 0)) return;
    const splitAmount = Number(txForm.splitAmount) || undefined;
    if (splitAmount && !txForm.splitPerson.trim()) {
      setMessage('اكتب اسم الشخص الآخر عشان ينضاف المبلغ الذي عليه إلى الديون.');
      return;
    }
    if (txForm.kind === 'debt' && !txForm.splitPerson.trim()) {
      setMessage('اكتب اسم الشخص الذي عليه المبلغ.');
      return;
    }
    const transaction: Transaction = {
      id: editingTxId ?? newId(),
      date: txForm.date,
      title: txForm.title.trim() || txForm.category.trim() || KIND_LABELS[txForm.kind],
      amount,
      kind: txForm.kind,
      category: txForm.category.trim(),
      note: txForm.note.trim(),
      status: txForm.needsReview ? 'review' : 'confirmed',
      splitPerson: txForm.splitPerson.trim() || undefined,
      splitAmount: txForm.kind === 'debt' ? undefined : splitAmount,
    };
    setState((current) => ({
      ...current,
      transactions: editingTxId
        ? current.transactions.map((tx) => (tx.id === editingTxId ? transaction : tx))
        : [transaction, ...current.transactions],
    }));
    setTxForm(emptyTxForm());
    setEditingTxId(null);
    setMessage(editingTxId ? 'تم تحديث العملية.' : 'تمت إضافة العملية.');
  };

  const editTransaction = (tx: Transaction) => {
    setEditingTxId(tx.id);
    setTxForm({
      date: tx.date,
      title: tx.title,
      amount: String(tx.amount),
      kind: tx.kind,
      category: tx.category,
      note: tx.note,
      splitPerson: tx.splitPerson ?? '',
      splitAmount: tx.splitAmount ? String(tx.splitAmount) : '',
      needsReview: tx.status === 'review',
    });
    setTab('transactions');
  };

  const deleteTransaction = (id: string) => {
    if (!window.confirm('حذف هذه العملية نهائيًا من هذا المتصفح؟')) return;
    setState((current) => ({
      ...current,
      transactions: current.transactions.filter((tx) => tx.id !== id),
    }));
  };

  const classify = (tx: Transaction, kind: TransactionKind) => {
    let splitPerson = tx.splitPerson;
    if (kind === 'debt' && !splitPerson) {
      splitPerson = window.prompt('اسم الشخص الذي عليه المبلغ:')?.trim() || undefined;
      if (!splitPerson) return;
    }
    setState((current) => ({
      ...current,
      transactions: current.transactions.map((item) =>
        item.id === tx.id
          ? { ...item, kind, status: 'confirmed', splitPerson }
          : item,
      ),
    }));
  };

  const addBankMessage = () => {
    const parsed = parseBankMessage(bankText, state.settings.reviewThreshold);
    if (!parsed.amount) {
      setMessage('ما قدرت أستخرج مبلغًا واضحًا من النص. جرّب إدخال العملية يدويًا.');
      return;
    }
    const transaction: Transaction = {
      id: newId(),
      date: todayString(),
      title: parsed.title,
      amount: parsed.amount,
      kind: parsed.kind,
      category: '',
      note: 'أُضيفت من نص رسالة بنكية',
      status: parsed.needsReview ? 'review' : 'confirmed',
    };
    setState((current) => ({
      ...current,
      transactions: [transaction, ...current.transactions],
    }));
    setBankText('');
    setMessage(
      parsed.needsReview
        ? 'أضفتها إلى قائمة المراجعة عشان تصنّفها بنفسك.'
        : 'أضفت العملية وصنّفتها تلقائيًا.',
    );
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as LedgerState;
      if (!parsed.settings || !Array.isArray(parsed.transactions)) {
        throw new Error('invalid');
      }
      setState({ ...defaultState(), ...parsed });
      setMessage('تم استيراد النسخة الاحتياطية.');
    } catch {
      setMessage('ملف النسخة الاحتياطية غير صالح.');
    }
  };

  return (
    <main className="shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Daftari Ledger</p>
          <h1>دفتري</h1>
          <p>مصروفاتك اليومية والتزاماتك وديونك وأهدافك الشهرية — في مكان واحد، وبياناتك تبقى في متصفحك.</p>
        </div>
        <label className="month-picker">
          الشهر
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
      </header>

      <nav className="tabs" aria-label="أقسام الدفتر">
        {(
          [
            ['overview', 'نظرة عامة'],
            ['transactions', 'العمليات'],
            ['debts', 'الديون'],
            ['obligations', 'الالتزامات'],
            ['goals', 'الأهداف الشهرية'],
            ['settings', 'الإعدادات والبيانات'],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            className={tab === value ? 'active' : ''}
            onClick={() => setTab(value)}
          >
            {label}
            {value === 'transactions' && totals.reviewCount > 0
              ? ` (${totals.reviewCount})`
              : ''}
          </button>
        ))}
      </nav>

      {message && <p className="notice">{message}</p>}

      {tab === 'overview' && (
        <section className="grid">
          <article className="card span-2">
            <h2>توزيع الشهر</h2>
            <Donut segments={segments} />
          </article>
          <article className="card">
            <h2>ميزانية المصروفات اليومية</h2>
            <p className="big">{money(remainingBudget)}</p>
            <p className="muted">
              المتبقي من {money(state.settings.dailyBudget)} — صرفت {money(totals.daily)}
            </p>
            <Progress label="المصروف" value={totals.daily} target={state.settings.dailyBudget} />
            <p>
              المسموح التقريبي لكل يوم متبقٍ: <strong>{money(Math.max(dailyAllowance, 0))}</strong>
            </p>
            {remainingBudget < 0 && (
              <p className="danger">تجاوزت الميزانية بمقدار {money(Math.abs(remainingBudget))}.</p>
            )}
          </article>
          <article className="card">
            <h2>ملخص الشهر</h2>
            <dl className="summary">
              <div><dt>الدخل المخطط</dt><dd>{money(state.settings.monthlyIncome)}</dd></div>
              <div><dt>التزامات مدفوعة</dt><dd>{money(totals.obligations)}</dd></div>
              <div><dt>تحويلات داخلية</dt><dd>{money(totals.internal)}</dd></div>
              <div><dt>دفعت عن غيري</dt><dd>{money(totals.debtPaidForOthers)}</dd></div>
              <div><dt>بانتظار التصنيف</dt><dd>{totals.reviewCount} عملية — {money(totals.reviewAmount)}</dd></div>
            </dl>
          </article>
          <article className="card span-2">
            <h2>أهداف الشهر</h2>
            <Progress label="استثمار" value={monthlyEntryTotal(state, 'investment', month)} target={state.settings.investmentTarget} />
            <Progress label="ادخار" value={monthlyEntryTotal(state, 'savings', month)} target={state.settings.savingsTarget} />
            <Progress label="صدقة" value={monthlyEntryTotal(state, 'charity', month)} target={state.settings.charityTarget} />
          </article>
        </section>
      )}

      {tab === 'transactions' && (
        <section className="stack">
          <article className="card">
            <h2>{editingTxId ? 'تعديل عملية' : 'إضافة عملية'}</h2>
            <form className="form-grid" onSubmit={submitTransaction}>
              <label>العنوان<input value={txForm.title} onChange={(e) => setTxForm({ ...txForm, title: e.target.value })} placeholder="مثال: قهوة من مقهى الحي" /></label>
              <label>المبلغ <Req /><input required type="number" min="0.01" step="0.01" placeholder="مثال: 25" value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} /></label>
              <label>التاريخ <Req /><input required type="date" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} /></label>
              <label>النوع
                <select value={txForm.kind} onChange={(e) => setTxForm({ ...txForm, kind: e.target.value as TransactionKind })}>
                  {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>التصنيف<input value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} placeholder="مثال: مقاهي، مطاعم، سيارة" /></label>
              <label>{txForm.kind === 'debt' ? <>اسم الشخص الذي عليه المبلغ <Req /></> : 'اسم الشخص الآخر (إن شاركك الدفع)'}
                <input value={txForm.splitPerson} onChange={(e) => setTxForm({ ...txForm, splitPerson: e.target.value })} placeholder="مثال: محمد" />
              </label>
              {txForm.kind !== 'debt' && (
                <label>المبلغ الذي على الشخص الآخر
                  <input type="number" min="0" step="0.01" value={txForm.splitAmount} onChange={(e) => setTxForm({ ...txForm, splitAmount: e.target.value })} placeholder="أدخل المبلغ الذي على الشخص الآخر — مثال: دفعت 60 منها 30 عليه" />
                </label>
              )}
              <label>ملاحظة<input placeholder="مثال: عشاء مع الأصدقاء" value={txForm.note} onChange={(e) => setTxForm({ ...txForm, note: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={txForm.needsReview} onChange={(e) => setTxForm({ ...txForm, needsReview: e.target.checked })} /> خلّها بانتظار التصنيف</label>
              <div className="actions">
                <button className="primary" type="submit">{editingTxId ? 'حفظ التعديل' : 'إضافة'}</button>
                {editingTxId && <button type="button" onClick={() => { setEditingTxId(null); setTxForm(emptyTxForm()); }}>إلغاء</button>}
              </div>
            </form>
          </article>

          <article className="card">
            <h2>لصق رسالة خصم بنكية</h2>
            <p className="muted">التحليل يتم محليًا في متصفحك. العمليات فوق {money(state.settings.reviewThreshold)} والتحويلات تروح لقائمة المراجعة، والبنزين يُحسب التزامًا خارج الميزانية اليومية.</p>
            <textarea rows={4} value={bankText} onChange={(e) => setBankText(e.target.value)} placeholder="الصق نص رسالة الخصم هنا…" />
            <button className="primary" onClick={addBankMessage}>تحليل وإضافة</button>
          </article>

          {reviewTransactions.length > 0 && (
            <article className="card warning-card">
              <h2>بانتظار تصنيفك</h2>
              {reviewTransactions.map((tx) => (
                <div className="list-row" key={tx.id}>
                  <div><strong>{tx.title}</strong><span>{tx.date} — {money(tx.amount)}</span></div>
                  <div className="actions wrap">
                    <button onClick={() => classify(tx, 'daily')}>مصروفات يومية</button>
                    <button onClick={() => classify(tx, 'obligation')}>التزامات</button>
                    <button onClick={() => classify(tx, 'debt')}>دين على شخص</button>
                    <button onClick={() => classify(tx, 'internal')}>تحويل داخلي</button>
                    <button className="danger-button" onClick={() => deleteTransaction(tx.id)}>لا تحسبها</button>
                  </div>
                </div>
              ))}
            </article>
          )}

          <article className="card">
            <div className="row-between">
              <h2>عمليات الشهر</h2>
              <button onClick={() => download(`daftari-${month}.csv`, transactionsToCsv(monthTransactions), 'text/csv;charset=utf-8')}>تصدير CSV</button>
            </div>
            {monthTransactions.length === 0 ? <p className="muted">لا توجد عمليات في هذا الشهر بعد.</p> : monthTransactions.map((tx) => (
              <div className="list-row" key={tx.id}>
                <div>
                  <strong>{tx.title}</strong>
                  <span>{tx.date} — {KIND_LABELS[tx.kind]}{tx.category ? ` — ${tx.category}` : ''}{tx.status === 'review' ? ' — بانتظار التصنيف' : ''}</span>
                  {tx.splitPerson && <span>على {tx.splitPerson}: {money(tx.kind === 'debt' ? tx.amount : tx.splitAmount ?? 0)}</span>}
                </div>
                <div className="row-end">
                  <strong>{money(tx.amount)}</strong>
                  {ownerAmount(tx) !== tx.amount && <span>عليّ: {money(ownerAmount(tx))}</span>}
                  <div className="actions">
                    <button onClick={() => editTransaction(tx)}>تعديل</button>
                    <button className="danger-button" onClick={() => deleteTransaction(tx.id)}>حذف</button>
                  </div>
                </div>
              </div>
            ))}
          </article>
        </section>
      )}

      {tab === 'debts' && (
        <section className="grid">
          <article className="card">
            <h2>الأرصدة</h2>
            {balances.length === 0 ? <p className="muted">لا توجد ديون مسجلة.</p> : balances.map((item) => (
              <div className="list-row" key={item.person}>
                <strong>{item.person}</strong>
                <span>{item.balance > 0 ? `عليه لي ${money(item.balance)}` : `عليّ له ${money(Math.abs(item.balance))}`}</span>
              </div>
            ))}
          </article>
          <article className="card">
            <h2>{editingDebtId ? 'تعديل حركة دين' : 'إضافة حركة دين'}</h2>
            <form className="form-grid" onSubmit={(e) => {
              e.preventDefault();
              if (!debtForm.person.trim() || !(Number(debtForm.amount) > 0)) return;
              const entry = { id: editingDebtId ?? newId(), date: debtForm.date, person: debtForm.person.trim(), group: debtForm.group.trim(), amount: Number(debtForm.amount), type: debtForm.type, note: debtForm.note.trim() };
              setState((current) => ({ ...current, debtEntries: editingDebtId ? current.debtEntries.map((item) => item.id === editingDebtId ? entry : item) : [entry, ...current.debtEntries] }));
              setDebtForm({ ...debtForm, person: '', amount: '', note: '' });
              setEditingDebtId(null);
            }}>
              <label>اسم الشخص <Req /><input required placeholder="مثال: محمد" value={debtForm.person} onChange={(e) => setDebtForm({ ...debtForm, person: e.target.value })} /></label>
              <label>المبلغ <Req /><input required type="number" min="0.01" step="0.01" placeholder="مثال: 100" value={debtForm.amount} onChange={(e) => setDebtForm({ ...debtForm, amount: e.target.value })} /></label>
              <label>النوع<select value={debtForm.type} onChange={(e) => setDebtForm({ ...debtForm, type: e.target.value as DebtEntryType })}>{Object.entries(DEBT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>التاريخ <Req /><input required type="date" value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} /></label>
              <label>فئة / مجموعة<input placeholder="مثال: أصدقاء، عائلة، عمل" value={debtForm.group} onChange={(e) => setDebtForm({ ...debtForm, group: e.target.value })} /></label>
              <label>ملاحظة<input placeholder="مثال: دفعت عنه تذكرة" value={debtForm.note} onChange={(e) => setDebtForm({ ...debtForm, note: e.target.value })} /></label>
              <div className="actions">
                <button className="primary" type="submit">{editingDebtId ? 'حفظ التعديل' : 'إضافة'}</button>
                {editingDebtId && <button type="button" onClick={() => { setEditingDebtId(null); setDebtForm({ date: todayString(), person: '', group: '', amount: '', type: 'lent', note: '' }); }}>إلغاء</button>}
              </div>
            </form>
          </article>
          <article className="card span-2">
            <h2>حركات الديون اليدوية</h2>
            {state.debtEntries.length === 0 ? <p className="muted">لا توجد حركات يدوية.</p> : state.debtEntries.map((entry) => (
              <div className="list-row" key={entry.id}>
                <div><strong>{entry.person}</strong><span>{entry.date} — {DEBT_LABELS[entry.type]}{entry.group ? ` — ${entry.group}` : ''}</span></div>
                <div className="row-end"><strong>{money(entry.amount)}</strong><div className="actions"><button onClick={() => { setEditingDebtId(entry.id); setDebtForm({ date: entry.date, person: entry.person, group: entry.group, amount: String(entry.amount), type: entry.type, note: entry.note }); }}>تعديل</button><button className="danger-button" onClick={() => setState((current) => ({ ...current, debtEntries: current.debtEntries.filter((item) => item.id !== entry.id) }))}>حذف</button></div></div>
              </div>
            ))}
          </article>
        </section>
      )}

      {tab === 'obligations' && (
        <section className="grid">
          <article className="card">
            <h2>{editingObligationId ? 'تعديل التزام شهري' : 'إضافة التزام شهري'}</h2>
            <form className="form-grid" onSubmit={(e) => {
              e.preventDefault();
              if (!obligationForm.name.trim() || !(Number(obligationForm.amount) > 0)) return;
              setState((current) => ({ ...current, obligations: editingObligationId ? current.obligations.map((o) => o.id === editingObligationId ? { ...o, name: obligationForm.name.trim(), amount: Number(obligationForm.amount), dueDay: Number(obligationForm.dueDay) || null, note: obligationForm.note.trim() } : o) : [{ id: newId(), name: obligationForm.name.trim(), amount: Number(obligationForm.amount), dueDay: Number(obligationForm.dueDay) || null, note: obligationForm.note.trim(), active: true }, ...current.obligations] }));
              setObligationForm({ name: '', amount: '', dueDay: '', note: '' });
              setEditingObligationId(null);
            }}>
              <label>الاسم <Req /><input required placeholder="مثال: إيجار، اشتراك إنترنت، بنزين" value={obligationForm.name} onChange={(e) => setObligationForm({ ...obligationForm, name: e.target.value })} /></label>
              <label>المبلغ <Req /><input required type="number" min="0.01" step="0.01" placeholder="مثال: 200" value={obligationForm.amount} onChange={(e) => setObligationForm({ ...obligationForm, amount: e.target.value })} /></label>
              <label>يوم الاستحقاق<input type="number" min="1" max="31" placeholder="مثال: 27" value={obligationForm.dueDay} onChange={(e) => setObligationForm({ ...obligationForm, dueDay: e.target.value })} /></label>
              <label>ملاحظة<input placeholder="مثال: يُخصم تلقائيًا" value={obligationForm.note} onChange={(e) => setObligationForm({ ...obligationForm, note: e.target.value })} /></label>
              <div className="actions">
                <button className="primary" type="submit">{editingObligationId ? 'حفظ التعديل' : 'إضافة'}</button>
                {editingObligationId && <button type="button" onClick={() => { setEditingObligationId(null); setObligationForm({ name: '', amount: '', dueDay: '', note: '' }); }}>إلغاء</button>}
              </div>
            </form>
          </article>
          <article className="card">
            <h2>التزاماتي</h2>
            <p className="muted">إجمالي النشطة شهريًا: {money(state.obligations.filter((item) => item.active).reduce((sum, item) => sum + item.amount, 0))}</p>
            {state.obligations.length === 0 ? <p className="muted">لا توجد التزامات مسجلة.</p> : state.obligations.map((item) => (
              <div className="list-row" key={item.id}>
                <div><strong>{item.name}</strong><span>{money(item.amount)}{item.dueDay ? ` — يوم ${item.dueDay}` : ''}</span></div>
                <div className="actions">
                  <button onClick={() => { setEditingObligationId(item.id); setObligationForm({ name: item.name, amount: String(item.amount), dueDay: item.dueDay ? String(item.dueDay) : '', note: item.note }); }}>تعديل</button>
                  <button onClick={() => setState((current) => ({ ...current, obligations: current.obligations.map((o) => o.id === item.id ? { ...o, active: !o.active } : o) }))}>{item.active ? 'إيقاف' : 'تفعيل'}</button>
                  <button className="danger-button" onClick={() => setState((current) => ({ ...current, obligations: current.obligations.filter((o) => o.id !== item.id) }))}>حذف</button>
                </div>
              </div>
            ))}
          </article>
        </section>
      )}

      {tab === 'goals' && (
        <section className="grid">
          <article className="card">
            <h2>{editingMonthlyId ? 'تعديل مبلغ شهري' : 'إضافة مبلغ شهري'}</h2>
            <form className="form-grid" onSubmit={(e) => {
              e.preventDefault();
              if (!(Number(monthlyForm.amount) > 0)) return;
              const entry = { id: editingMonthlyId ?? newId(), month: monthlyForm.month, type: monthlyForm.type, amount: Number(monthlyForm.amount), note: monthlyForm.note.trim() };
              setState((current) => ({ ...current, monthlyEntries: editingMonthlyId ? current.monthlyEntries.map((item) => item.id === editingMonthlyId ? entry : item) : [entry, ...current.monthlyEntries] }));
              setMonthlyForm({ ...monthlyForm, amount: '', note: '' });
              setEditingMonthlyId(null);
            }}>
              <label>النوع<select value={monthlyForm.type} onChange={(e) => setMonthlyForm({ ...monthlyForm, type: e.target.value as MonthlyEntryType })}>{Object.entries(MONTHLY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>الشهر <Req /><input required type="month" value={monthlyForm.month} onChange={(e) => setMonthlyForm({ ...monthlyForm, month: e.target.value })} /></label>
              <label>المبلغ <Req /><input required type="number" min="0.01" step="0.01" placeholder="مثال: 500" value={monthlyForm.amount} onChange={(e) => setMonthlyForm({ ...monthlyForm, amount: e.target.value })} /></label>
              <label>ملاحظة<input placeholder="مثال: تحويل يوم الراتب" value={monthlyForm.note} onChange={(e) => setMonthlyForm({ ...monthlyForm, note: e.target.value })} /></label>
              <div className="actions">
                <button className="primary" type="submit">{editingMonthlyId ? 'حفظ التعديل' : 'إضافة'}</button>
                {editingMonthlyId && <button type="button" onClick={() => { setEditingMonthlyId(null); setMonthlyForm({ month: todayString().slice(0, 7), type: 'investment', amount: '', note: '' }); }}>إلغاء</button>}
              </div>
            </form>
          </article>
          <article className="card">
            <h2>المجاميع التراكمية</h2>
            {(Object.keys(MONTHLY_LABELS) as MonthlyEntryType[]).map((type) => (
              <div className="list-row" key={type}><strong>{MONTHLY_LABELS[type]}</strong><span>هذا الشهر {money(monthlyEntryTotal(state, type, month))} — الكل {money(monthlyEntryTotal(state, type))}</span></div>
            ))}
          </article>
          <article className="card span-2">
            <h2>السجل</h2>
            {state.monthlyEntries.length === 0 ? <p className="muted">لا توجد مبالغ شهرية بعد.</p> : [...state.monthlyEntries].sort((a, b) => b.month.localeCompare(a.month)).map((entry) => (
              <div className="list-row" key={entry.id}>
                <div><strong>{MONTHLY_LABELS[entry.type]}</strong><span>{entry.month}{entry.note ? ` — ${entry.note}` : ''}</span></div>
                <div className="row-end"><strong>{money(entry.amount)}</strong><div className="actions"><button onClick={() => { setEditingMonthlyId(entry.id); setMonthlyForm({ month: entry.month, type: entry.type, amount: String(entry.amount), note: entry.note }); }}>تعديل</button><button className="danger-button" onClick={() => setState((current) => ({ ...current, monthlyEntries: current.monthlyEntries.filter((item) => item.id !== entry.id) }))}>حذف</button></div></div>
              </div>
            ))}
          </article>
        </section>
      )}

      {tab === 'settings' && (
        <section className="grid">
          <article className="card">
            <h2>الخطة الشهرية</h2>
            <div className="form-grid">
              {(
                [
                  ['monthlyIncome', 'الدخل الشهري المخطط'],
                  ['dailyBudget', 'ميزانية المصروفات اليومية'],
                  ['investmentTarget', 'هدف الاستثمار'],
                  ['savingsTarget', 'هدف الادخار'],
                  ['charityTarget', 'هدف الصدقة'],
                  ['reviewThreshold', 'حد مراجعة العمليات'],
                ] as [keyof LedgerState['settings'], string][]
              ).map(([key, label]) => (
                <label key={key}>{label}
                  <input type="number" min="0" step="0.01" placeholder="مثال: 1000" value={state.settings[key]} onChange={(e) => setState((current) => ({ ...current, settings: { ...current.settings, [key]: Number(e.target.value) || 0 } }))} />
                </label>
              ))}
            </div>
          </article>
          <article className="card">
            <h2>بياناتك</h2>
            <p className="muted">كل البيانات محفوظة في localStorage داخل هذا المتصفح فقط. لا يوجد حساب ولا خادم ولا تتبع. خذ نسخة احتياطية قبل مسح بيانات المتصفح أو تغيير الجهاز.</p>
            <div className="actions wrap">
              <button onClick={() => download('daftari-backup.json', JSON.stringify(state, null, 2), 'application/json')}>تنزيل نسخة احتياطية JSON</button>
              <label className="file-button">استيراد نسخة احتياطية<input type="file" accept="application/json" onChange={(e) => void importBackup(e.target.files?.[0])} /></label>
              <button onClick={() => { if (window.confirm('استبدال بياناتك الحالية ببيانات تجريبية وهمية؟')) setState(demoState()); }}>تحميل بيانات تجريبية</button>
              <button className="danger-button" onClick={() => { if (window.confirm('حذف كل بيانات الدفتر من هذا المتصفح؟')) setState(defaultState()); }}>تصفير الدفتر</button>
            </div>
          </article>
        </section>
      )}

      <footer>
        <span>دفتري — مشروع مفتوح المصدر لإدارة المصروفات الشخصية بالعربية.</span>
        <span>البيانات محلية ولا تغادر جهازك.</span>
      </footer>
    </main>
  );
}
