import type { ScenarioInputs, ScenarioResult } from '../../engine/model';
import { BalanceChart, IncomeChart } from '../charts';
import { Assumptions, KeyNumber, Note, ShowMath, Table } from '../components';
import { k, pct } from '../format';
import { completeOrder, rmdStartAge, type AccountKind } from '../../engine/cashflow';

const KIND_NAMES: Record<AccountKind, string> = {
  taxable: 'taxable',
  '457b': 'traditional 457(b)',
  pretax: 'other pre-tax (TSP, IRA)',
  roth457: 'Roth 457(b)',
  roth: 'Roth IRA',
};

export function Plan({ inputs, result }: { inputs: ScenarioInputs; result: ScenarioResult }) {
  const { projection, monteCarlo: mc, sustainable } = result;
  const a = inputs.assumptions;
  const retiredRows = projection.rows.filter((r) => r.retired);
  const spendingNeed = inputs.expenses.core;
  const success = mc.successRate;
  const income = retiredRows.map((r) => ({
    age: r.memberAge,
    pension: r.pension,
    job: r.job,
    socialSecurity: r.socialSecurity,
    withdrawals: r.withdrawals.taxable + r.withdrawals['457b'] + r.withdrawals.roth457 + r.withdrawals.pretax + r.withdrawals.roth,
    shortfall: r.shortfall,
  }));
  const balances = mc.percentiles.map((p, i) => ({ ...p, expected: projection.rows[i]!.balance }));
  const suspended = projection.rows.some((r) => r.pensionSuspended);
  return (
    <div className="stack">
      <div className="keys">
        <KeyNumber
          label="Chance your savings last"
          value={pct(success, 0)}
          tone={success >= 0.85 ? 'good' : success >= 0.7 ? 'warn' : 'bad'}
          sub={`${mc.paths.toLocaleString()} market paths, spending ${k(spendingNeed)} a year to age ${a.longevityAge}`}
        />
        <KeyNumber
          label="Most you can spend"
          value={`${k(sustainable)}/yr`}
          sub="Flat core spending in today's dollars that lasts to your plan age, with average returns. Health costs and the mortgage come on top."
        />
        <KeyNumber
          label="Savings after your first year retired"
          value={k(projection.rows.find((r) => r.retired)?.balance ?? 0)}
          sub={`End of ${projection.rows.find((r) => r.retired)?.year ?? ''}, today's dollars, average returns`}
        />
      </div>
      {suspended && <Note kind="warn">Your second job is full-time with an RSA employer, so your pension is suspended while you work there.</Note>}
      {!projection.success && <Note kind="warn">With average returns, savings run out in {projection.depletedYear}. The table under Show the math shows whether later income, such as Social Security, rebuilds them.</Note>}
      <Assumptions
        items={[
          ['Returns', `Stocks ${pct(a.returns.stocks.mean)} (volatility ${pct(a.returns.stocks.volatility)}), bonds ${pct(a.returns.bonds.mean)}, cash ${pct(a.returns.cash.mean)}`],
          ['Inflation', pct(a.inflation)],
          ['Pension COLA', `${pct(a.pensionCola)} (not guaranteed)`],
          ['Taxes', '2026 federal brackets, indexed to inflation. Alabama amounts and the income limits for taxing Social Security are fixed in law, so they are not. Second-job pay also has 7.65% Social Security and Medicare tax'],
          ['Withdrawal order', completeOrder(inputs.withdrawalOrder).map((kind) => KIND_NAMES[kind]).join(' → ')],
        ]}
      />
      <IncomeChart data={income} />
      <BalanceChart data={balances} />
      <ShowMath>
        <p>
          Each year: income (pension, second job, Social Security) pays spending first. Withdrawals cover the rest plus taxes, in your withdrawal order. Extra income is
          saved to the taxable account. All figures are today's dollars.
        </p>
        <p>
          Required minimum distributions (RMDs): from age {rmdStartAge(inputs.member.birth.year)} the IRS makes you take a minimum each year from your
          traditional 457(b) and other pre-tax accounts, even if you don&apos;t need it: last December 31&apos;s balance divided by the IRS Uniform Lifetime
          Table number for your age (24.6 at 75). It is taxed as income. Whatever you don&apos;t spend goes to the taxable account. Roth accounts have no RMDs.
          Your spouse&apos;s accounts follow your spouse&apos;s age.
        </p>
        <Table
          caption="Year-by-year cash flow (today's dollars)"
          head={['Year', 'Age', 'Pension', 'Job', 'Social Security', 'Withdrawals', 'Of which RMD', 'Taxes', 'Spending wanted', 'Balance']}
          rows={projection.rows.map((r) => [
            String(r.year),
            String(r.memberAge),
            k(r.pension),
            k(r.job),
            k(r.socialSecurity),
            k(r.withdrawals.taxable + r.withdrawals['457b'] + r.withdrawals.roth457 + r.withdrawals.pretax + r.withdrawals.roth),
            r.rmd > 0 ? k(r.rmd) : '\u2014',
            k(r.taxes),
            k(r.spending),
            k(r.balance),
          ])}
        />
        <p className="hint">
          Spending wanted is core spending plus health costs and the mortgage. In years savings can&apos;t cover it, less is actually spent. Before you retire,
          taxes and spending show $0 because the table tracks only savings while you work. Of which RMD shows a dash when no minimum is due: before RMD age,
          or when no pre-tax savings are left.
        </p>
      </ShowMath>
    </div>
  );
}
