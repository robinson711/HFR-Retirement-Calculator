// @vitest-environment jsdom
// Screen tests: every tab renders without errors and passes the axe accessibility rules that jsdom can check.
// jsdom has no layout engine, so these do not test phone widths, overlap or color contrast; outside reviewers
// and browser checks cover those.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeAll } from 'vitest';
import { App } from './App';

beforeAll(() => {
  // Recharts' ResponsiveContainer needs ResizeObserver, which jsdom doesn't provide.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // jsdom has no matchMedia; the app and charts may ask for it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

const TABS = ['You and your pay', 'Pension', 'Savings and income', 'Plan', 'Compare', 'Survivors', 'Summary', 'Rules and sources'];

async function axeViolations() {
  const results = await axe.run(document.body, {
    // Layout-dependent rules can't run in jsdom.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
}

describe('every tab', () => {
  for (const name of TABS) {
    it(`renders "${name}" without errors and with no detectable accessibility problems`, async () => {
      const errors: unknown[] = [];
      const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args));
      render(<App />);
      await act(async () => {
        fireEvent.click(screen.getByRole('tab', { name }));
      });
      const panel = document.getElementById('panel');
      expect(panel).toBeTruthy();
      expect(panel!.textContent!.length).toBeGreaterThan(50);
      expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);
      expect(await axeViolations()).toEqual([]);
      spy.mockRestore();
      expect(errors).toEqual([]);
    }, 60000);
  }
});
