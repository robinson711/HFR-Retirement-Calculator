// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { computeScenario, defaultInputs, type ScenarioInputs } from '../../engine/model';
import { Pension } from './Pension';

afterEach(cleanup);

// Recharts' ResponsiveContainer needs ResizeObserver, which jsdom doesn't provide.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const noop = () => {};

function show(inputs: ScenarioInputs) {
  const result = computeScenario(inputs, 20);
  render(<Pension inputs={inputs} result={result} set={noop} />);
  return result;
}

describe('Pension screen warnings', () => {
  it('warns when the PLOP is limited and the Option 1 estimate is unreliable, and shows no negative pension', () => {
    const b = defaultInputs({ year: 2026, month: 12 });
    const inputs: ScenarioInputs = {
      ...b,
      rsaAccountBalance: 600000,
      retirement: { ...b.retirement, targetServiceYears: 20 },
      member: { ...b.member, birth: { year: 1965, month: 1 } },
      plop: { ...b.plop, months: 12 },
      survivor: { ...b.survivor, option: 'option1' },
    };
    const r = show(inputs);
    expect(r.pension.finalMonthly).toBeGreaterThanOrEqual(0);
    expect(screen.getByText(/outside what the rough model can handle/)).toBeTruthy();
    expect(screen.getByText(/A PLOP can't take the pension below \$0/)).toBeTruthy();
    expect(screen.getAllByText('Estimate (unreliable)').length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/Monthly pension\$\d/);
  });

  it('shows neither warning for the default member', () => {
    show({ ...defaultInputs({ year: 2026, month: 12 }), plop: { months: 12, destination: '457b', per1000Override: null } });
    expect(screen.queryByText(/outside what the rough model can handle/)).toBeNull();
    expect(screen.queryByText(/A PLOP can't take the pension below \$0/)).toBeNull();
  });
});
