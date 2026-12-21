// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

afterEach(cleanup);

it('offers a way out instead of a blank page, and clears saved inputs only when asked', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  window.localStorage.setItem('hfr-retirement-scenario-v1', '{}');
  const Broken = () => {
    throw new Error('boom');
  };
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('alert').textContent).toContain('Something went wrong');
  expect(window.localStorage.getItem('hfr-retirement-scenario-v1')).toBe('{}');
  fireEvent.click(screen.getByRole('button', { name: /Clear saved inputs/ }));
  expect(window.localStorage.getItem('hfr-retirement-scenario-v1')).toBeNull();
  log.mockRestore();
});
