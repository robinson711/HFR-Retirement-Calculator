// Checks a saved or imported scenario value by value, so a damaged or hand-edited file can't break the page.
// Anything of the wrong type, or a choice the app doesn't offer, falls back to the default.
import { SCHEDULE, type ScenarioInputs } from '../engine/model';
import type { Account, AccountKind } from '../engine/cashflow';

const CHOICES: Record<string, readonly string[]> = {
  filing: ['mfj', 'single'],
  preset: ['conservative', 'base', 'optimistic'],
  'member.tier': ['tier1', 'tier2', 'tier2-converted'],
  'pay.grade': Object.keys(SCHEDULE.grades),
  'sickLeave.workSchedule': ['fireSuppression', 'fortyHour'],
  'sickLeave.choice': ['cash', 'credit'],
  'survivor.option': ['maximum', 'option1', 'option2', 'option3', 'option4'],
  'socialSecurity.member.source': ['statement', 'estimate'],
  'socialSecurity.spouse.source': ['statement', 'estimate'],
  'insurance.source': ['city', 'manual'],
  'insurance.medical': ['ppo', 'hdhp', 'none'],
  'insurance.tier': ['self', 'spouse', 'children', 'family'],
  'insurance.voluntaryTier': ['self', 'spouse', 'children', 'family'],
  'insurance.dental': ['none', 'self', 'plus1', 'family'],
  'insurance.vision': ['none', 'self', 'plus1', 'family'],
  'insurance.accident': ['none', 'low', 'high'],
  'insurance.cancer': ['none', 'low', 'median', 'high'],
  'insurance.medicare.path': ['medigap', 'advantage'],
};
const KINDS: AccountKind[] = ['457b', 'roth457', 'pretax', 'taxable', 'roth'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isMonth = (v: unknown) => isObj(v) && isNum(v.year) && Number.isInteger(v.month) && (v.month as number) >= 1 && (v.month as number) <= 12;

function clean(value: unknown, base: unknown, path: string): unknown {
  if (typeof base === 'number') return isNum(value) ? value : base;
  if (typeof base === 'boolean') return typeof value === 'boolean' ? value : base;
  if (typeof base === 'string') return typeof value === 'string' && (!CHOICES[path] || CHOICES[path].includes(value)) ? value : base;
  // Optional figures and dates are empty (null) by default.
  if (base === null) return isNum(value) || isMonth(value) ? value : null;
  if (isObj(base)) {
    if (!isObj(value)) return base;
    if ('month' in base && 'year' in base && !isMonth(value)) return base;
    return Object.fromEntries(Object.entries(base).map(([key, b]) => [key, clean(value[key], b, path ? `${path}.${key}` : key)]));
  }
  return base;
}

const numbersOnly = (v: unknown) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter((e): e is [string, number] => /^\d{4}$/.test(e[0]) && isNum(e[1])));

function cleanAccount(a: Account): Account[] {
  if (!KINDS.includes(a.kind) || typeof a.id !== 'string') return [];
  const alloc = (isObj(a.allocation) ? a.allocation : {}) as Obj;
  const n = (v: unknown) => (isNum(v) ? v : 0);
  return [
    {
      id: a.id,
      label: typeof a.label === 'string' ? a.label : a.id,
      kind: a.kind,
      owner: a.owner === 'spouse' ? 'spouse' : 'member',
      balance: n(a.balance),
      contribution: n(a.contribution),
      allocation: { stocks: n(alloc.stocks), bonds: n(alloc.bonds), cash: n(alloc.cash) },
      ...(isNum(a.basisPct) ? { basisPct: a.basisPct } : {}),
      ...(a.notHeld === true ? { notHeld: true } : {}),
    },
  ];
}

export function sanitizeInputs(merged: ScenarioInputs, base: ScenarioInputs): ScenarioInputs {
  const out = clean(merged, base, '') as ScenarioInputs;
  const accounts = merged.accounts.flatMap(cleanAccount);
  const order = Array.isArray(merged.withdrawalOrder) ? merged.withdrawalOrder.filter((x) => KINDS.includes(x)) : [];
  const promotions = Array.isArray(merged.pay.promotions) ? merged.pay.promotions : [];
  out.accounts = accounts.length ? accounts : base.accounts;
  out.withdrawalOrder = order.length ? order : base.withdrawalOrder;
  out.pay.promotions = promotions
    .filter((p) => isObj(p) && p.grade in SCHEDULE.grades && isNum(p.fiscalYear))
    .map((p) => ({ grade: p.grade, fiscalYear: p.fiscalYear }));
  out.pay.step = Math.min(SCHEDULE.grades[out.pay.grade]!.length, Math.max(1, Math.round(out.pay.step)));
  out.pay.knownPay = { overtime: numbersOnly(merged.pay.knownPay.overtime), exact: numbersOnly(merged.pay.knownPay.exact) };
  // Sizes that set how much work a page load does.
  out.assumptions.longevityAge = Math.min(110, Math.max(70, Math.round(out.assumptions.longevityAge)));
  out.monteCarloPaths = base.monteCarloPaths;
  if (isObj(merged.plop)) {
    if (isNum(merged.plop.purchaseAmount)) out.plop.purchaseAmount = merged.plop.purchaseAmount;
    if (merged.plop.destination === null) out.plop.destination = null;
  }
  return out;
}
