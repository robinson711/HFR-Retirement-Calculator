import { computeScenario, defaultInputs, type ScenarioInputs } from '../engine/model';
import { fromSaved } from './state';

const load = (v: unknown) => fromSaved(v as Partial<ScenarioInputs>);

describe('saved and imported scenarios', () => {
  it('round-trips a normal scenario, optional figures included', () => {
    const i = defaultInputs();
    i.rsaAccountBalance = 120000;
    i.retirement.dateOverride = { year: 2041, month: 3 };
    i.pay.promotions = [{ grade: '16P', fiscalYear: 2030 }];
    i.pay.knownPay.overtime = { '2025': 5000 };
    i.survivor.letter.maximum = 7000;
    i.plop = { months: 12, destination: 'large-purchase', per1000Override: 7.1, purchaseAmount: 20000 };
    i.accounts[2]!.notHeld = true;
    const back = load(JSON.parse(JSON.stringify(i)));
    expect({ ...back, today: i.today }).toEqual(i);
  });
  it.each([
    ['wrong types', { accounts: 'x', expenses: null, assumptions: { inflation: 'high' }, member: { tier: 'tier9', birth: { year: 1990, month: 40 } } }],
    ['an unknown grade', { pay: { grade: '99Z', step: 500, promotions: [{ grade: 'nope', fiscalYear: 2030 }, null] } }],
    ['missing pieces', { survivor: { option: 'option2' }, accounts: [{ id: 'a', kind: 'roth' }, null], withdrawalOrder: ['gold'] }],
    ['a huge plan age', { assumptions: { longevityAge: 1e9 }, monteCarloPaths: 1e9 }],
  ])('still gives a working estimate from a file with %s', (_name, saved) => {
    const r = computeScenario(load(saved), 5);
    expect(Number.isFinite(r.pension.finalMonthly)).toBe(true);
    expect(Number.isFinite(r.sustainable)).toBe(true);
  });
  it('rejects something that is not a scenario', () => {
    expect(() => load(null)).toThrow('not an HFR retirement scenario');
    expect(() => load([1])).toThrow('not an HFR retirement scenario');
  });
});
