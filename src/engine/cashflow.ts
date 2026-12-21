// Year-by-year cash flow in today's dollars, plus Monte Carlo and the sustainable-spending solver.
//
// Conventions:
//  - One row per calendar year, from the start year to the year the member reaches the longevity age.
//  - Everything is in today's dollars. Returns, the pension COLA and the mortgage are converted to real terms
//    with the inflation assumption. Tax brackets are assumed to be indexed to inflation.
//  - Before retirement, accounts grow with contributions; spending is assumed to come from pay.
//  - From the retirement year on, income (pension, second job, Social Security) pays spending first, then
//    withdrawals cover the rest plus taxes, in the chosen account order. Extra income goes to the taxable account.
import { normal, mulberry32 } from './random';
import { ruleValue } from './rules';
import { computeTax, type FilingStatus } from './tax';

/** 457b = traditional (pre-tax) 457(b); roth457 = Roth 457(b), taxed like a Roth. */
export type AccountKind = '457b' | 'roth457' | 'pretax' | 'taxable' | 'roth';
export type AssetClass = 'stocks' | 'bonds' | 'cash';
export type Allocation = Record<AssetClass, number>;

export interface Account {
  id: string;
  label: string;
  kind: AccountKind;
  owner: 'member' | 'spouse';
  balance: number;
  /** Annual contribution in today's dollars until the owner's retirement year. */
  contribution: number;
  allocation: Allocation;
  /** Taxable accounts: cost basis as a share of the balance. */
  basisPct?: number;
  /** The member said they don't have this account: it counts as zero. */
  notHeld?: boolean;
}

/** Accounts as the projection sees them: any the member doesn't have count as zero. */
export function heldAccounts(accounts: Account[]): Account[] {
  return accounts.map((a) => (a.notHeld ? { ...a, balance: 0, contribution: 0 } : a));
}

export interface Assumptions {
  inflation: number;
  returns: Record<AssetClass, { mean: number; volatility: number }>;
  longevityAge: number;
  pensionCola: number;
}

export interface SocialSecurity {
  /** Monthly benefit in today's dollars at the claiming age. */
  monthly: number;
  claimAge: number;
}

export interface SecondJob {
  annual: number;
  endAge: number;
  rsaEmployer: boolean;
  /** Full-time work for an RSA employer suspends the pension (ERS Handbook, Postretirement Employment). */
  fullTime: boolean;
}

export interface PlanInputs {
  startYear: number;
  filing: FilingStatus;
  memberBirthYear: number;
  spouseBirthYear: number | null;
  retirementYear: number;
  /** Months of pension in the retirement year (e.g. retiring April 1 = 9). */
  firstYearPensionMonths: number;
  /** Monthly pension after option and PLOP, in dollars of the retirement year. */
  pensionMonthly: number;
  /** Monthly survivor pension if the member dies (from the chosen option). */
  survivorMonthly: number;
  /** Year the member dies, for survivor views. null = lives to the longevity age. */
  memberDeathYear: number | null;
  /** Lump sums at retirement in today's dollars. */
  plopLumpSum: number;
  plopDestination: string | null;
  sickLeaveCashAfterTax: number;
  /** Annual, holiday and comp leave paid at retirement, after tax, today's dollars. */
  leaveCashAfterTax?: number;
  /** Part of that payout deferred into the traditional 457(b), today's dollars. */
  leaveDeferral?: number;
  /** City pay earned in the retirement year before retiring, today's dollars. It fills the lower brackets first. */
  retirementYearWages?: number;
  secondJob: SecondJob | null;
  /** Use the retired public safety officer exclusion (IRC 402(l)) on health premiums while the member is alive. */
  psoPremiumExclusion?: boolean;
  socialSecurity: { member: SocialSecurity | null; spouse: SocialSecurity | null };
  expenses: {
    core: number;
    healthPre65: number;
    healthPost65: number;
    /** Nominal annual mortgage payment and payoff year. */
    mortgageAnnual: number;
    mortgagePayoffYear: number;
  };
  accounts: Account[];
  withdrawalOrder: AccountKind[];
  assumptions: Assumptions;
}

export interface YearRow {
  year: number;
  memberAge: number;
  spouseAge: number | null;
  retired: boolean;
  pension: number;
  job: number;
  socialSecurity: number;
  withdrawals: Record<AccountKind, number>;
  taxes: number;
  /** Premiums excluded from federal income under the public safety officer rule, today's dollars. */
  psoExcluded: number;
  spending: number;
  core: number;
  healthcare: number;
  mortgage: number;
  balance: number;
  balances: Record<AccountKind, number>;
  shortfall: number;
  /** Required minimum distributions taken this year (part of withdrawals), today's dollars. */
  rmd: number;
  pensionSuspended: boolean;
}

export interface Projection {
  rows: YearRow[];
  success: boolean;
  depletedYear: number | null;
  endingBalance: number;
}

const KINDS: AccountKind[] = ['taxable', '457b', 'pretax', 'roth457', 'roth'];
const zeroByKind = (): Record<AccountKind, number> => ({ taxable: 0, '457b': 0, roth457: 0, pretax: 0, roth: 0 });

/** The withdrawal order with every account type in it. A missing roth457 goes just before roth. */
export function completeOrder(order: AccountKind[]): AccountKind[] {
  const out = [...order];
  if (!out.includes('roth457')) {
    const r = out.indexOf('roth');
    out.splice(r === -1 ? out.length : r, 0, 'roth457');
  }
  for (const k of KINDS) if (!out.includes(k)) out.push(k);
  return out;
}

/** Age required minimum distributions start, by birth year (IRC 401(a)(9)(C)(v)). */
export function rmdStartAge(birthYear: number): number {
  const ages = ruleValue<{ born1951to1959: number; born1960orLater: number }>('tax:federal.rmdStartAge');
  if (birthYear >= 1960) return ages.born1960orLater;
  if (birthYear >= 1951) return ages.born1951to1959;
  return 72;
}

/**
 * Required minimum distribution for a year: last December 31 balance / the Uniform Lifetime Table period for the
 * owner's age that year. Only pre-tax accounts (traditional 457(b), TSP, 401(k), IRA); Roth accounts have none.
 */
export function requiredMinimum(kind: AccountKind, birthYear: number, year: number, priorYearEndBalance: number): number {
  if (kind !== '457b' && kind !== 'pretax') return 0;
  const age = year - birthYear;
  if (age < rmdStartAge(birthYear) || priorYearEndBalance <= 0) return 0;
  const table = ruleValue<Record<string, number>>('tax:federal.rmdUniformTable');
  const ages = Object.keys(table).map(Number);
  const period = table[String(Math.min(age, Math.max(...ages)))]!;
  return priorYearEndBalance / period;
}

/** Real return for one year from a nominal draw. */
const toReal = (nominal: number, inflation: number) => (1 + nominal) / (1 + inflation) - 1;

export type ReturnDraw = (year: number) => Record<AssetClass, number>;

export const expectedReturns = (a: Assumptions): ReturnDraw => () => ({
  stocks: a.returns.stocks.mean,
  bonds: a.returns.bonds.mean,
  cash: a.returns.cash.mean,
});

export function project(plan: PlanInputs, draw: ReturnDraw = expectedReturns(plan.assumptions), coreOverride?: number): Projection {
  // Older saved scenarios may not list every account type; take any missing ones last, Roths before last.
  const withdrawalOrder = completeOrder(plan.withdrawalOrder);
  const a = plan.assumptions;
  const accounts = plan.accounts.map((acc) => ({ ...acc, basis: (acc.basisPct ?? 1) * acc.balance, rolledIn: 0 }));
  const endYear = plan.memberBirthYear + a.longevityAge;
  const rows: YearRow[] = [];
  let depletedYear: number | null = null;
  const core = coreOverride ?? plan.expenses.core;
  const pensionRealFactor = (1 + a.pensionCola) / (1 + a.inflation);
  const psoLimit = ruleValue<number>('tax:federal.psoPremiumExclusion');
  // Today's dollars are the dollars of the year before the plan starts (the current year).
  const baseYear = plan.startYear - 1;
  // Someone retiring later in the current year has no row for that year, so their lump sums go into the first row.
  const lumpSumYear = plan.retirementYear === baseYear ? plan.startYear : plan.retirementYear;
  // Share of the retirement year still worked and paid (retiring April 1 = 3/12).
  const workedShare = Math.min(1, Math.max(0, (12 - plan.firstYearPensionMonths) / 12));

  for (let year = plan.startYear; year <= endYear; year++) {
    const memberAge = year - plan.memberBirthYear;
    const spouseAge = plan.spouseBirthYear === null ? null : year - plan.spouseBirthYear;
    const retired = year >= plan.retirementYear;
    const memberAlive = plan.memberDeathYear === null || year < plan.memberDeathYear;

    // Balances on December 31 of last year, for required minimum distributions.
    const yearStart = new Map(accounts.map((acc) => [acc, acc.balance]));
    // A surviving spouse treats the member's accounts as their own (spousal rollover).
    const ownerBirthYear = (acc: Account) =>
      acc.owner === 'spouse' || !memberAlive ? (plan.spouseBirthYear ?? plan.memberBirthYear) : plan.memberBirthYear;
    let rmdTotal = 0;

    // Lump sums at retirement.
    if (year === lumpSumYear) {
      const dest = accounts.find((x) => x.id === plan.plopDestination) ?? accounts.find((x) => x.kind === 'taxable');
      if (dest && plan.plopLumpSum > 0) {
        dest.balance += plan.plopLumpSum;
        if (dest.kind === 'taxable') dest.basis += plan.plopLumpSum;
        // A PLOP rolled into a 457(b) keeps the 10% early-withdrawal tax the 457(b)'s own money doesn't have.
        if (dest.kind === '457b' && dest.owner === 'member') dest.rolledIn += plan.plopLumpSum;
      }
      const taxable = accounts.find((x) => x.kind === 'taxable');
      if (taxable && plan.sickLeaveCashAfterTax > 0) {
        taxable.balance += plan.sickLeaveCashAfterTax;
        taxable.basis += plan.sickLeaveCashAfterTax;
      }
      const leaveCash = plan.leaveCashAfterTax ?? 0;
      if (taxable && leaveCash > 0) {
        taxable.balance += leaveCash;
        taxable.basis += leaveCash;
      }
      const deferred = plan.leaveDeferral ?? 0;
      const trad457 = accounts.find((x) => x.kind === '457b' && x.owner === 'member') ?? accounts.find((x) => x.kind === '457b');
      if (deferred > 0 && trad457) trad457.balance += deferred;
      else if (deferred > 0 && taxable) {
        taxable.balance += deferred;
        taxable.basis += deferred;
      }
    }

    // Growth for the year.
    const r = draw(year);
    for (const acc of accounts) {
      const nominal = acc.allocation.stocks * r.stocks + acc.allocation.bonds * r.bonds + acc.allocation.cash * r.cash;
      const growth = 1 + toReal(nominal, a.inflation);
      acc.balance *= growth;
      acc.rolledIn *= growth;
      // Contributions come from pay, so in the retirement year they run only for the months still worked.
      const paidShare = !retired ? 1 : year === plan.retirementYear ? workedShare : 0;
      if (paidShare > 0 && acc.contribution > 0) {
        acc.balance += acc.contribution * paidShare;
        if (acc.kind === 'taxable') acc.basis += acc.contribution * paidShare;
      }
    }

    // Income.
    // In the retirement year the second job covers only the months after leaving the City.
    const jobShare = year === plan.retirementYear ? 1 - workedShare : 1;
    const job = plan.secondJob && retired && memberAlive && memberAge < plan.secondJob.endAge ? plan.secondJob.annual * jobShare : 0;
    // Social Security and Medicare tax come out of second-job pay.
    const payrollTax =
      Math.min(job, ruleValue<number>('social-security:taxableMax')) * ruleValue<number>('tax:payroll.socialSecurityRate') +
      job * ruleValue<number>('tax:payroll.medicareRate');
    const pensionSuspended = !!(plan.secondJob && job > 0 && plan.secondJob.rsaEmployer && plan.secondJob.fullTime);
    let pension = 0;
    if (retired) {
      const months = year === plan.retirementYear ? plan.firstYearPensionMonths : 12;
      const real = Math.pow(pensionRealFactor, year - plan.retirementYear);
      // Pension is in retirement-year dollars; bring it to today's dollars.
      const toToday = Math.pow(1 + a.inflation, -(plan.retirementYear - baseYear));
      const monthly = memberAlive ? plan.pensionMonthly : plan.survivorMonthly;
      pension = pensionSuspended ? 0 : monthly * months * real * toToday;
    }
    let ss = 0;
    const ssm = plan.socialSecurity.member;
    if (ssm && memberAlive && memberAge >= ssm.claimAge) ss += ssm.monthly * 12;
    const sss = plan.socialSecurity.spouse;
    if (sss && spouseAge !== null && spouseAge >= sss.claimAge) ss += sss.monthly * 12;
    // A widowed spouse keeps the larger of the two benefits (simplified).
    if (!memberAlive && ssm && sss && spouseAge !== null && spouseAge >= sss.claimAge) ss = Math.max(ssm.monthly, sss.monthly) * 12;

    // Spending.
    // Each of you moves to the after-65 cost at your own 65th birthday, so while only one of you is 65 the household pays
    // half of each figure.
    const ages = [...(memberAlive ? [memberAge] : []), ...(spouseAge !== null ? [spouseAge] : [])];
    const share65 = ages.length ? ages.filter((x) => x >= 65).length / ages.length : 0;
    const healthcare = retired ? plan.expenses.healthPre65 * (1 - share65) + plan.expenses.healthPost65 * share65 : 0;
    const mortgage =
      retired && year <= plan.expenses.mortgagePayoffYear ? plan.expenses.mortgageAnnual / Math.pow(1 + a.inflation, year - baseYear) : 0;
    const coreSpend = retired ? core : 0;
    // In the retirement year, pay covers spending for the months before the pension starts.
    const retiredShare = year === plan.retirementYear ? 1 - workedShare : 1;
    const spending = (coreSpend + healthcare + mortgage) * retiredShare;

    const withdrawals = zeroByKind();
    let taxes = 0;
    // The $3,000 is fixed in law (not indexed), so it shrinks in today's dollars. Health spending stands in for premiums.
    const psoCap = plan.psoPremiumExclusion && retired && memberAlive ? Math.min(psoLimit / Math.pow(1 + a.inflation, year - baseYear), healthcare * retiredShare) : 0;
    let psoExcluded = 0;
    let shortfall = 0;
    if (retired) {
      const over65Count = (memberAlive && memberAge >= 65 ? 1 : 0) + (spouseAge !== null && spouseAge >= 65 ? 1 : 0);
      const filing: FilingStatus = plan.filing === 'mfj' && memberAlive ? 'mfj' : plan.filing === 'mfj' ? 'single' : plan.filing;
      // Required minimum distributions come out first, whatever the spending need (IRC 401(a)(9)).
      const rmds = new Map<(typeof accounts)[number], number>();
      for (const acc of accounts) {
        const r = requiredMinimum(acc.kind, ownerBirthYear(acc), year, yearStart.get(acc) ?? 0);
        if (r > 0) rmds.set(acc, Math.min(r, acc.balance));
      }
      rmdTotal = [...rmds.values()].reduce((a, v) => a + v, 0);
      // Withdrawals for a cash need: the RMDs, then the rest in the chosen account order.
      const pick = (cash: number) => {
        const amounts = new Map(rmds);
        let remaining = Math.max(0, cash) - rmdTotal;
        for (const kind of withdrawalOrder) {
          for (const acc of accounts.filter((x) => x.kind === kind)) {
            if (remaining <= 0) break;
            const w = Math.min(acc.balance - (amounts.get(acc) ?? 0), remaining);
            if (w <= 0) continue;
            amounts.set(acc, (amounts.get(acc) ?? 0) + w);
            remaining -= w;
          }
        }
        return { amounts, short: Math.max(0, remaining) };
      };
      // Iterate: withdrawals depend on taxes, taxes on withdrawals.
      const need = spending + payrollTax - (pension + job + ss);
      const priceLevel = Math.pow(1 + a.inflation, year - baseYear);
      // City pay from earlier in the retirement year uses up the deduction and low brackets. The tax on that pay alone is
      // already taken out of the paycheck, so only the extra is counted.
      const earlierWages = year === plan.retirementYear ? (plan.retirementYearWages ?? 0) : 0;
      const earlierWagesTax =
        earlierWages > 0
          ? computeTax({
              filing,
              calendarYear: year,
              priceLevel,
              over65Count,
              pension: 0,
              wages: earlierWages,
              pretaxWithdrawals: 0,
              socialSecurity: 0,
              capitalGains: 0,
              earlyWithdrawalPenaltyBase: 0,
            }).total
          : 0;
      let tax = 0;
      let picked = pick(need);
      for (let iter = 0; iter < 8; iter++) {
        picked = pick(need + tax);
        const take = zeroByKind();
        let gains = 0;
        let penaltyBase = 0;
        for (const [acc, w] of picked.amounts) {
          take[acc.kind] += w;
          if (acc.kind === 'taxable' && acc.balance > 0) gains += w * Math.max(0, 1 - acc.basis / acc.balance);
          const ownerAge = acc.owner === 'member' ? memberAge : (spouseAge ?? memberAge);
          // 457(b) has no 10% penalty after separation; IRA/TSP withdrawals before 59 1/2 do (simplified).
          if (acc.kind === 'pretax' && ownerAge < 60) penaltyBase += w;
          // Money rolled in from another plan (a PLOP) does have it (IRS Topic 558). The plan's own money is used first.
          if (acc.kind === '457b' && ownerAge < 60) penaltyBase += Math.max(0, w - (acc.balance - acc.rolledIn));
        }
        const t = computeTax({
          filing,
          calendarYear: year,
          priceLevel,
          over65Count,
          pension,
          wages: job + earlierWages,
          pretaxWithdrawals: take['457b'] + take.pretax,
          socialSecurity: ss,
          capitalGains: gains,
          earlyWithdrawalPenaltyBase: penaltyBase,
          // Only the RSA pension and the City 457(b) come from the plans of the employer you retired from.
          psoExclusion: Math.min(psoCap, pension + take['457b']),
        });
        psoExcluded = Math.min(psoCap, pension + take['457b']);
        const total = t.total - earlierWagesTax;
        const done = Math.abs(total - tax) < 0.5;
        tax = total;
        if (done) break;
      }
      picked = pick(need + tax);
      taxes = tax + payrollTax;
      // Apply the final withdrawals.
      let withdrawn = 0;
      for (const [acc, w] of picked.amounts) {
        if (acc.kind === 'taxable' && acc.balance > 0) acc.basis -= acc.basis * (w / acc.balance);
        if (acc.rolledIn > 0) acc.rolledIn = Math.min(acc.rolledIn, Math.max(0, acc.balance - w));
        acc.balance -= w;
        withdrawals[acc.kind] += w;
        withdrawn += w;
      }
      shortfall = picked.short;
      // Surplus income, or an RMD larger than the need, goes to the taxable account.
      const surplus = withdrawn - Math.max(0, need + tax) + Math.max(0, -(need + tax));
      if (surplus > 0.005) {
        const taxable = accounts.find((x) => x.kind === 'taxable');
        if (taxable) {
          taxable.balance += surplus;
          taxable.basis += surplus;
        }
      }
      if (shortfall > 0.5 && depletedYear === null) depletedYear = year;
    }

    const balances = zeroByKind();
    for (const acc of accounts) balances[acc.kind] += acc.balance;
    rows.push({
      year,
      memberAge,
      spouseAge,
      retired,
      pension,
      job,
      socialSecurity: ss,
      withdrawals,
      taxes,
      psoExcluded,
      spending,
      core: coreSpend * retiredShare,
      healthcare: healthcare * retiredShare,
      mortgage: mortgage * retiredShare,
      balance: KINDS.reduce((s, k) => s + balances[k], 0),
      balances,
      shortfall,
      rmd: rmdTotal,
      pensionSuspended,
    });
  }
  const last = rows[rows.length - 1];
  return { rows, success: depletedYear === null, depletedYear, endingBalance: last ? last.balance : 0 };
}

export interface MonteCarloResult {
  paths: number;
  successRate: number;
  /** Balance percentiles by year (today's dollars). */
  percentiles: Array<{ year: number; age: number; p10: number; p50: number; p90: number }>;
}

export function randomReturns(a: Assumptions, rand: () => number): ReturnDraw {
  return () => ({
    stocks: a.returns.stocks.mean + a.returns.stocks.volatility * normal(rand),
    bonds: a.returns.bonds.mean + a.returns.bonds.volatility * normal(rand),
    cash: a.returns.cash.mean + a.returns.cash.volatility * normal(rand),
  });
}

export function monteCarlo(plan: PlanInputs, paths = 1000, seed = 12345, coreOverride?: number): MonteCarloResult {
  const rand = mulberry32(seed);
  const results: Projection[] = [];
  for (let i = 0; i < paths; i++) results.push(project(plan, randomReturns(plan.assumptions, rand), coreOverride));
  const first = results[0]!;
  const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
  const percentiles = first.rows.map((row, idx) => {
    const vals = results.map((r) => r.rows[idx]!.balance).sort((x, y) => x - y);
    return { year: row.year, age: row.memberAge, p10: pct(vals, 0.1), p50: pct(vals, 0.5), p90: pct(vals, 0.9) };
  });
  return { paths, successRate: results.filter((r) => r.success).length / paths, percentiles };
}

/** Highest flat core spending (today's dollars) that lasts to the longevity age with expected returns. */
export function sustainableSpending(plan: PlanInputs, draw?: ReturnDraw): number {
  // No retirement years before the plan age: there is no spending to solve for.
  if (plan.retirementYear > plan.memberBirthYear + plan.assumptions.longevityAge) return 0;
  let lo = 0;
  let hi = 1_000_000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (project(plan, draw, mid).success) lo = mid;
    else hi = mid;
  }
  return lo;
}
