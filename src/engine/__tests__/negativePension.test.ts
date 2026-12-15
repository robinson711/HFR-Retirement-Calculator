// Regression for the December 11, 2026 audit: Option 1 fell to $0 with extreme inputs, and a PLOP then showed a
// negative pension (e.g. -$278 a month).
import { computePension, defaultInputs, type ScenarioInputs } from '../model';
import type { SurvivorOption } from '../survivor';

const OPTIONS: SurvivorOption[] = ['maximum', 'option1', 'option2', 'option3'];

function scenario(o: { balance: number | null; plopMonths: number; service: number; birthYear: number; option: SurvivorOption }): ScenarioInputs {
  const b = defaultInputs({ year: 2026, month: 12 });
  return {
    ...b,
    rsaAccountBalance: o.balance,
    retirement: { ...b.retirement, targetServiceYears: o.service },
    member: { ...b.member, birth: { year: o.birthYear, month: 1 } },
    plop: { ...b.plop, months: o.plopMonths },
    survivor: { ...b.survivor, option: o.option },
  };
}

describe('pension is never negative', () => {
  it('reproduces the audit case and keeps it at $0 or more', () => {
    // Before the fix: Option 1 estimate $0, PLOP 12 months, final pension about -$499 a month.
    const p = computePension(scenario({ balance: 600000, plopMonths: 12, service: 20, birthYear: 1965, option: 'option1' }));
    expect(p.chosen.unreliable).toBe(true);
    expect(p.finalMonthly).toBeGreaterThanOrEqual(0);
    expect(p.plop.limited).toBe(true);
    expect(p.plop.monthlyReduction).toBeLessThanOrEqual(p.chosen.retireeMonthly + 1e-9);
  });

  it('holds across balances, PLOP months, service, ages and options', () => {
    let checked = 0;
    for (const balance of [null, 300000, 600000, 2000000])
      for (const plopMonths of [0, 12, 24])
        for (const service of [10, 20, 30])
          for (const birthYear of [1965, 1975, 1990])
            for (const option of OPTIONS) {
              const p = computePension(scenario({ balance, plopMonths, service, birthYear, option }));
              expect(p.finalMonthly).toBeGreaterThanOrEqual(0);
              expect(p.survivorMonthly).toBeGreaterThanOrEqual(0);
              for (const o of p.options) expect(o.retireeMonthly).toBeGreaterThanOrEqual(0);
              checked++;
            }
    expect(checked).toBe(4 * 3 * 3 * 3 * 4);
  }, 30000);

  it('leaves the default member unchanged and not flagged', () => {
    const p = computePension(scenario({ balance: null, plopMonths: 12, service: 25, birthYear: 1990, option: 'option1' }));
    expect(p.plop.limited).toBe(false);
    expect(p.options.some((o) => o.unreliable)).toBe(false);
  });
});
