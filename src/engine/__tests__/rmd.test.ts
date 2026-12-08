// Required minimum distributions, and a spouse who reaches Medicare with you.
import { project, requiredMinimum, rmdStartAge } from '../cashflow';
import { computePension, defaultInputs, planInputs, takeHomeComparison, type ScenarioInputs } from '../model';

const base = (): ScenarioInputs => defaultInputs({ year: 2026, month: 12 });

describe('required minimum distributions', () => {
  it('start at 73 for people born 1951-1959 and 75 from 1960 (IRC 401(a)(9)(C)(v))', () => {
    expect(rmdStartAge(1959)).toBe(73);
    expect(rmdStartAge(1960)).toBe(75);
  });

  it('divide last year-end balance by the Uniform Lifetime Table period, pre-tax accounts only', () => {
    // Born 1960: none at 74, then age 75 uses 24.6 and age 80 uses 20.2.
    expect(requiredMinimum('457b', 1960, 2034, 246000)).toBe(0);
    expect(requiredMinimum('457b', 1960, 2035, 246000)).toBeCloseTo(10000, 6);
    expect(requiredMinimum('pretax', 1960, 2040, 202000)).toBeCloseTo(10000, 6);
    expect(requiredMinimum('roth457', 1960, 2040, 202000)).toBe(0);
    expect(requiredMinimum('roth', 1960, 2040, 202000)).toBe(0);
    expect(requiredMinimum('taxable', 1960, 2040, 202000)).toBe(0);
  });

  it('come out of the 457(b) from 75 even when the pension covers spending, and the extra is saved', () => {
    const i = base();
    const plan = planInputs(i, computePension(i));
    const rich = {
      ...plan,
      expenses: { ...plan.expenses, core: 0, healthPre65: 0, healthPost65: 0, mortgageAnnual: 0 },
      accounts: plan.accounts.map((a) => (a.kind === '457b' ? { ...a, balance: 500000 } : a)),
    };
    const rows = project(rich).rows;
    const at74 = rows.find((r) => r.memberAge === 74)!;
    const at75 = rows.find((r) => r.memberAge === 75)!;
    expect(at74.rmd).toBe(0);
    expect(at75.rmd).toBeGreaterThan(0);
    expect(at75.withdrawals['457b']).toBeCloseTo(at75.rmd - at75.withdrawals.pretax, 0);
    expect(at75.taxes).toBeGreaterThan(at74.taxes);
  });
});

describe('Medicare at 65 with a spouse on your City coverage', () => {
  it('moves a spouse who is 65 too onto Medicare and off City medical', () => {
    const i = base(); // spouse born the same year, PPO you + spouse
    const t = takeHomeComparison(i, computePension(i));
    const keys = t.at65!.premiums.lines.map((l) => l.key);
    expect(t.at65!.spouseOnMedicare).toBe(true);
    expect(keys).toContain('spousePartB');
    expect(keys).toContain('spouseMedigap');
    expect(keys).not.toContain('familyOnCity');
  });

  it('keeps a younger spouse on the City plan', () => {
    const i = { ...base(), survivor: { ...base().survivor, beneficiaryBirth: { year: 1995, month: 1 } } };
    const t = takeHomeComparison(i, computePension(i));
    const keys = t.at65!.premiums.lines.map((l) => l.key);
    expect(t.at65!.spouseOnMedicare).toBe(false);
    expect(keys).not.toContain('spousePartB');
    expect(keys).toContain('familyOnCity');
  });
});
