// Fixes from the December 2026 accuracy audit.
import { project, sustainableSpending } from '../cashflow';
import { computeLeave, computePension, deathByYear, defaultInputs, inServiceDeathEligibility, planInputs, plopToDestination, PLOP_PURCHASE, type ScenarioInputs } from '../model';
import { averageFinalSalary } from '../pension';
import { fiscalYearOf } from '../service';
import { computeTaxNominal } from '../tax';

const base = (): ScenarioInputs => defaultInputs({ year: 2026, month: 12 });

describe('PLOP taxes', () => {
  it('is federal income only: Alabama exempts RSA benefits, the lump sum included', () => {
    const i = { ...base(), plop: { months: 24, destination: PLOP_PURCHASE, per1000Override: null } };
    const p = computePension(i);
    const d = plopToDestination(i, p);
    const year = p.retirementDate.year;
    // Taxed on top of the pension and the leave payout of the same year, with that year's price level.
    const level = Math.pow(1 + i.assumptions.inflation, year - i.today.year);
    const taxOn = (lump: number) =>
      computeTaxNominal(
        { filing: 'mfj', calendarYear: year, over65Count: 0, pension: p.finalMonthly * (13 - p.retirementDate.month) + lump, wages: computeLeave(i, p).payout.total, pretaxWithdrawals: 0, socialSecurity: 0, capitalGains: 0, earlyWithdrawalPenaltyBase: 0 },
        level,
      );
    const without = taxOn(0);
    const withLump = taxOn(p.plop.lumpSum);
    // More federal tax can only lower Alabama's, because Alabama deducts it.
    expect(withLump.alabama).toBeLessThanOrEqual(without.alabama);
    expect(d.tax).toBeCloseTo(withLump.total - without.total, 2);
  });
});

describe('cash flow dollars and the retirement year', () => {
  it('brings the pension to today’s dollars from the current year', () => {
    const i = base();
    const p = computePension(i);
    const plan = planInputs(i, p);
    const row = project(plan).rows.find((r) => r.year === plan.retirementYear)!;
    const expected = (p.finalMonthly * plan.firstYearPensionMonths) / Math.pow(1 + i.assumptions.inflation, plan.retirementYear - i.today.year);
    expect(row.pension).toBeCloseTo(expected, 4);
  });

  it('charges spending only for the retired part of the retirement year, and keeps saving before it', () => {
    const i = { ...base(), retirement: { targetServiceYears: 25, dateOverride: { year: 2040, month: 7 } } };
    const plan = planInputs(i, computePension(i));
    expect(plan.firstYearPensionMonths).toBe(6);
    const rows = project(plan).rows;
    const ret = rows.find((r) => r.year === 2040)!;
    const next = rows.find((r) => r.year === 2041)!;
    expect(ret.core).toBeCloseTo(i.expenses.core / 2, 6);
    expect(next.core).toBeCloseTo(i.expenses.core, 6);
  });

  it('has nothing to solve when the plan age comes before retirement', () => {
    const i = base();
    const plan = planInputs(i, computePension(i));
    expect(sustainableSpending({ ...plan, assumptions: { ...plan.assumptions, longevityAge: 45 } })).toBe(0);
  });
});

describe('sick leave cash', () => {
  it('takes Social Security and Medicare tax out of the cash, as wages', () => {
    const covered = computePension(base()).sickLeave;
    const i = base();
    const notCovered = computePension({ ...i, socialSecurity: { ...i.socialSecurity, cityJobCovered: false } }).sickLeave;
    expect(notCovered.cashAfterTax - covered.cashAfterTax).toBeCloseTo(covered.cashGross * 0.062, 2);
  });
});

describe('death before retirement', () => {
  it('figures the in-service survivor pension on the average salary at the date of death', () => {
    const i = base();
    const p = computePension(i);
    const e = inServiceDeathEligibility(i, p)!;
    const afs = averageFinalSalary(p.salary.filter((y) => y.fiscalYear < fiscalYearOf(e.date)), 3);
    expect(afs).toBeLessThan(p.maximum.afs);
    const rowYear = deathByYear(i, p).find((r) => r.eligible)!;
    expect(rowYear.survivorMonthly).toBeLessThan(p.maximum.monthly);
  });

  it('starts the refund from the RSA balance the member entered', () => {
    const i = base();
    const estimated = deathByYear(i, computePension(i))[0]!.lumpSum;
    const entered = { ...i, rsaAccountBalance: 500000 };
    expect(deathByYear(entered, computePension(entered))[0]!.lumpSum).toBeGreaterThan(estimated + 300000);
  });
});

describe('earlier years of pay', () => {
  it('steps back one step a year and leaves out years before the service start', () => {
    const i = { ...base(), member: { ...base().member, hire: { year: 2020, month: 1 } }, retirement: { targetServiceYears: 25, dateOverride: { year: 2028, month: 1 } } };
    const p = computePension(i);
    const fy2026 = p.salary.find((y) => y.fiscalYear === 2026)!;
    const fy2027 = p.salary.find((y) => y.fiscalYear === 2027)!;
    expect(fy2026.step).toBe(fy2027.step - 1);
    expect(p.salary.some((y) => y.fiscalYear < fiscalYearOf(i.member.hire))).toBe(false);
  });
});
