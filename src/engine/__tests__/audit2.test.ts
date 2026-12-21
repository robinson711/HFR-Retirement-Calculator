// Fixes from the second full audit (December 21, 2026).
import { project, sustainableSpending, type PlanInputs } from '../cashflow';
import { comparisons, computeLeave, computePension, defaultInputs, planInputs, plopCashMayOwePenalty, plopToDestination, resolveSocialSecurity, type ScenarioInputs } from '../model';
import { computeTax, computeTaxNominal } from '../tax';

const make = (change: (i: ScenarioInputs) => void = () => {}, today = { year: 2026, month: 12 }): ScenarioInputs => {
  const i = defaultInputs(today);
  change(i);
  return i;
};
const planOf = (i: ScenarioInputs, over: Partial<PlanInputs> = {}) => planInputs(i, computePension(i), over);
const flat = { stocks: { mean: 0, volatility: 0 }, bonds: { mean: 0, volatility: 0 }, cash: { mean: 0, volatility: 0 } };
const none = { pension: 0, wages: 0, pretaxWithdrawals: 0, socialSecurity: 0, capitalGains: 0, earlyWithdrawalPenaltyBase: 0 };

describe('taxes in a later year', () => {
  it('does not push the same income into higher federal brackets because of inflation', () => {
    const now = computeTax({ ...none, filing: 'mfj', calendarYear: 2040, over65Count: 0, pension: 90000 });
    const later = computeTaxNominal({ ...none, filing: 'mfj', calendarYear: 2040, over65Count: 0, pension: 180000 }, 2);
    expect(later.federal).toBeCloseTo(2 * now.federal, 6);
  });
  it('keeps the Social Security thresholds fixed, so more of the benefit is taxed over time', () => {
    const at = (priceLevel: number) => computeTax({ ...none, filing: 'mfj', calendarYear: 2045, over65Count: 0, pension: 20000, socialSecurity: 30000, priceLevel }).taxableSocialSecurity;
    // Provisional income is $35,000: $1,500 taxable against $32,000 now; at doubled prices the bases are $16,000 and $22,000.
    expect(at(1)).toBeCloseTo(1500, 6);
    expect(at(2)).toBeCloseTo(0.85 * 13000 + 3000, 6);
  });
  it('figures the leave payout tax with the retirement year price level', () => {
    const i = make();
    const p = computePension(i);
    const l = computeLeave(i, p);
    const level = Math.pow(1 + i.assumptions.inflation, p.retirementDate.year - 2026);
    const tax = (wages: number) => computeTaxNominal({ ...none, filing: 'mfj', calendarYear: p.retirementDate.year, over65Count: 0, pension: l.otherPension, wages }, level).total;
    expect(l.without.incomeTax).toBeCloseTo(tax(l.payout.total) - tax(0), 4);
  });
});

describe('leave payout', () => {
  it('uses the pay in effect in the last month worked', () => {
    // Retiring January 2040 is in FY2040, whose raise started in October 2039.
    const p = computePension(make());
    expect(p.finalPay!.fiscalYear).toBe(2040);
    expect(computeLeave(make(), p).hourlyRate).toBeCloseTo(p.finalPay!.base / 2912, 8);
    // Retiring October 1 means the last month worked was September, the fiscal year before.
    const oct = computePension(make((i) => { i.retirement.dateOverride = { year: 2040, month: 10 }; }));
    expect(oct.finalPay!.fiscalYear).toBe(2040);
  });
  it('taxes a PLOP paid in cash on top of the leave payout', () => {
    const cash = make((i) => { i.plop = { months: 24, destination: 'taxable', per1000Override: null }; });
    const noLeave = make((i) => { i.plop = { ...cash.plop }; i.leave.annualHours = 0; i.leave.holidayHours = 0; i.sickLeave.balanceHours = 0; i.sickLeave.usedHoursPerYear = 145.6; });
    const tax = (i: ScenarioInputs) => plopToDestination(i, computePension(i)).tax;
    expect(tax(cash)).toBeGreaterThan(tax(noLeave) + 1000);
  });
});

describe('cash flow', () => {
  it('keeps the lump sums when you retire later this calendar year', () => {
    const i = make((x) => {
      x.member.hire = { year: 2002, month: 6 };
      x.member.birth = { year: 1977, month: 1 };
      x.retirement.dateOverride = { year: 2027, month: 6 };
      x.plop = { months: 24, destination: '457b', per1000Override: null };
    }, { year: 2027, month: 1 });
    const plan = planOf(i, { assumptions: { ...i.assumptions, returns: flat, inflation: 0 } });
    const none = { ...plan, plopLumpSum: 0, sickLeaveCashAfterTax: 0, leaveCashAfterTax: 0 };
    expect(plan.plopLumpSum).toBeGreaterThan(100000);
    const gain = project(plan, undefined, 0).rows[0]!.balance - project(none, undefined, 0).rows[0]!.balance;
    expect(gain).toBeCloseTo(plan.plopLumpSum + plan.sickLeaveCashAfterTax + plan.leaveCashAfterTax!, 0);
  });
  it('takes Social Security and Medicare tax out of second-job pay, and only for the months after retiring', () => {
    const i = make((x) => { x.secondJob.enabled = true; x.retirement.dateOverride = { year: 2040, month: 7 }; });
    const plan = planOf(i);
    const rows = project(plan).rows.filter((r) => r.job > 0);
    expect(rows[0]!.job).toBeCloseTo(20000, 6);
    expect(rows[1]!.job).toBeCloseTo(40000, 6);
    const without = computeTax({ ...none, filing: 'mfj', calendarYear: 2041, over65Count: 0, pension: rows[1]!.pension, wages: 40000, psoExclusion: rows[1]!.psoExcluded, priceLevel: Math.pow(1.025, 15) });
    const w = rows[1]!.withdrawals;
    if (w.taxable + w['457b'] + w.pretax === 0) expect(rows[1]!.taxes).toBeCloseTo(without.total + 3060, 0);
    else expect(rows[1]!.taxes).toBeGreaterThan(without.total + 3059);
  });
  it('taxes a mid-year pension on top of the pay already earned that year', () => {
    const plan = planOf(make((x) => { x.retirement.dateOverride = { year: 2040, month: 7 }; }));
    expect(plan.retirementYearWages).toBeGreaterThan(30000);
    const tax = (p: PlanInputs) => project(p).rows.find((r) => r.year === 2040)!.taxes;
    expect(tax(plan)).toBeGreaterThan(tax({ ...plan, retirementYearWages: 0 }) + 500);
  });
  it('charges the 10% early tax on a PLOP rolled into the 457(b), but not on its own money', () => {
    const i = make((x) => {
      x.plop = { months: 24, destination: '457b', per1000Override: null };
      x.withdrawalOrder = ['457b', 'taxable', 'pretax', 'roth457', 'roth'];
    });
    const plan = planOf(i, { assumptions: { ...i.assumptions, returns: flat, inflation: 0 }, sickLeaveCashAfterTax: 0, leaveCashAfterTax: 0 });
    const own = plan.accounts.find((a) => a.id === '457b')!;
    own.balance = 0;
    own.contribution = 0;
    const row = (p: PlanInputs) => project(p, undefined, 90000).rows.find((r) => r.year === 2040)!;
    const rolled = row(plan);
    const ownMoney = row({ ...plan, plopLumpSum: 0, accounts: plan.accounts.map((a) => (a.id === '457b' ? { ...a, balance: plan.plopLumpSum } : a)) });
    expect(ownMoney.withdrawals['457b']).toBeGreaterThan(10000);
    expect(rolled.taxes - ownMoney.taxes).toBeGreaterThan(0.095 * ownMoney.withdrawals['457b']);
  });
  it('moves each spouse to the after-65 health cost at their own 65th birthday', () => {
    const rows = project(planOf(make((x) => { x.survivor.beneficiaryBirth = { year: 1985, month: 1 }; }))).rows;
    const at = (year: number) => rows.find((r) => r.year === year)!.healthcare;
    expect(at(2049)).toBe(14000);
    expect(at(2052)).toBe(10500);
    expect(at(2055)).toBe(7000);
  });
  it('still solves for a sustainable spending level', () => {
    const plan = planOf(make());
    const s = sustainableSpending(plan);
    expect(project(plan, undefined, s - 1).success).toBe(true);
    expect(project(plan, undefined, s + 50).success).toBe(false);
  });
});

describe('Compare', () => {
  const date = (d: { year: number; month: number }) => `${d.year}-${d.month}`;
  it('retires a year apart when an exact month is picked', () => {
    const c = comparisons(make((i) => { i.retirement.dateOverride = { year: 2040, month: 4 }; }), 2)[0]!;
    expect(c.variants.map((v) => date(v.retirementDate))).toEqual(['2040-4', '2039-4']);
  });
  it('compares sick leave cash and credit on the same date even when credit is your choice', () => {
    const c = comparisons(make((i) => { i.sickLeave.choice = 'credit'; }), 2).find((x) => x.title.startsWith('Sick leave'))!;
    expect(date(c.variants[0]!.retirementDate)).toBe(date(c.variants[1]!.retirementDate));
  });
});

describe('other checks', () => {
  it('has no spouse Social Security for a single filer', () => {
    const i = make((x) => { x.filing = 'single'; });
    expect(resolveSocialSecurity(i, computePension(i)).benefits.spouse).toBeNull();
  });
  it('flags a cash PLOP that may owe the 10% tax: before the year you turn 50, under 25 years worked', () => {
    const flag = (birthYear: number, year: number) => {
      const i = make((x) => { x.member.birth.year = birthYear; x.retirement.dateOverride = { year, month: 1 }; });
      return plopCashMayOwePenalty(i, computePension(i));
    };
    expect(flag(1993, 2039)).toBe(true);
    expect(flag(1993, 2040)).toBe(false); // 25 years worked
    expect(flag(1989, 2039)).toBe(false); // turns 50 that year
  });
});
