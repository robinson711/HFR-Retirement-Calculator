import { takeHomeComparison, type PensionResult, type ScenarioInputs } from '../../engine/model';
import { tierRules } from '../../engine/pension';
import { KeyNumber, MoneyField, Note, Section, ShowMath, Table } from '../components';
import { dollars, monthly, pct } from '../format';
import type { Setter } from './You';

const yr = (v: number) => (Math.abs(v) < 0.5 ? '—' : dollars(Math.round(v)));
const mo = (v: number) => (Math.abs(v) < 0.5 ? '—' : monthly(v / 12));

/** What stops coming out of the check at retirement, and take-home pay now vs. retired. */
export function TakeHome({ inputs, pension, set }: { inputs: ScenarioInputs; pension: PensionResult; set: Setter }) {
  const t = takeHomeComparison(inputs, pension);
  const rate = tierRules(inputs.member.tier).contributionRate;
  const health = inputs.takeHome ?? { healthNowMonthly: 0, healthRetiredMonthly: 0 };
  const setHealth = (key: 'healthNowMonthly' | 'healthRetiredMonthly', v: number) =>
    set((s) => ({ ...s, takeHome: { ...(s.takeHome ?? { healthNowMonthly: 0, healthRetiredMonthly: 0 }), [key]: v } }));
  const lines = t.lines.filter((l) => l.key === 'health' || Math.abs(l.working) >= 0.5 || Math.abs(l.retired) >= 0.5);
  const stopped = t.lines.filter((l) => l.retired < 0.5 && l.working >= 0.5).reduce((a, l) => a + l.working, 0);
  const gap = t.workingNet - t.retiredNet;

  return (
    <Section title="Take-home pay: working vs. retired" who="you">
      <p className="lead">
        Your pension is smaller than your pay, but much less comes out of it. Here is your last full year of work (FY{t.fiscalYear}) next to your first year
        retired ({t.retirementYear}), in the same dollars.
      </p>
      <div className="keys">
        <KeyNumber label="Take-home while working" value={`${monthly(t.workingNet / 12)}/mo`} sub={`From ${monthly(t.workingGross / 12)}/mo gross pay`} />
        <KeyNumber label="Take-home retired" value={`${monthly(t.retiredNet / 12)}/mo`} sub={`From ${monthly(t.retiredGross / 12)}/mo pension`} />
        <KeyNumber
          label="Retired vs. working"
          value={pct(t.netRatio, 0)}
          sub={`of your take-home, from a pension that is ${pct(t.grossRatio, 0)} of your pay${gap > 0 ? `: about ${monthly(gap / 12)} a month less` : ''}`}
          tone={t.netRatio >= 0.8 ? 'good' : undefined}
        />
      </div>
      <p className="takehome-stops">
        About <strong>{monthly(stopped / 12)}</strong> a month that comes out of your check now stops when you retire.
      </p>

      <Table
        caption={`Take-home pay per year: FY${t.fiscalYear} pay vs. ${t.retirementYear} pension`}
        head={['', 'Working', 'Retired']}
        rows={[
          ['Gross pay or pension', yr(t.workingGross), yr(t.retiredGross)],
          ...lines.map((l) =>
            l.key === 'health' && !t.healthEntered
              ? [l.label, 'Not entered', 'Not entered']
              : [l.label, l.working >= 0.5 ? `−${yr(l.working)}` : '—', l.retired >= 0.5 ? `−${yr(l.retired)}` : 'Stops'],
          ),
          ['Take-home per year', yr(t.workingNet), yr(t.retiredNet)],
          ['Take-home per month', mo(t.workingNet), mo(t.retiredNet)],
        ]}
      />

      <div className="row wrap">
        <MoneyField
          label="Health insurance from your check now (per month)"
          value={health.healthNowMonthly}
          step={10}
          onChange={(v) => setHealth('healthNowMonthly', v)}
          hint="From your pay stub. Today's dollars."
        />
        <MoneyField
          label="Retiree health premium before 65 (per month)"
          value={health.healthRetiredMonthly}
          step={10}
          onChange={(v) => setHealth('healthRetiredMonthly', v)}
          hint="Ask the City of Huntsville benefits office for the retiree rate for your coverage. Today's dollars."
        />
      </div>

      <h3>What stops coming out of your check</h3>
      <ul>
        <li>
          <strong>RSA retirement contribution ({pct(rate)} of your pay).</strong> You stop paying into RSA when you retire.
        </li>
        <li>
          <strong>Alabama income tax.</strong> RSA pensions are exempt from Alabama income tax if you live in Alabama. If you move, check that state&apos;s rules.
        </li>
        <li>
          <strong>Social Security and Medicare tax</strong>
          {inputs.socialSecurity.cityJobCovered ? ' (7.65% of pay)' : ' (1.45% Medicare)'}. A pension is not earnings, so neither comes out of it.
        </li>
        <li>
          <strong>457(b) contributions.</strong> These come out of pay, so they stop when your pay does. You start drawing on the account instead.
        </li>
      </ul>
      <h3>What still comes out</h3>
      <ul>
        <li>
          <strong>Federal income tax.</strong> The pension is taxable income. You choose how much RSA withholds on Form W-4P.
          {inputs.psoPremiumExclusion && health.healthRetiredMonthly > 0 && ' Up to $3,000 a year of health premiums is left out of it (retired public safety officer exclusion).'}
        </li>
        <li>
          <strong>Health insurance.</strong> Retiree premiums are often higher than what you pay now, so enter both above.
        </li>
        <li>Anything else you choose to have taken out, such as dues or extra insurance. These aren&apos;t in the table.</li>
      </ul>

      <Note>
        Taxes are figured as if this were your household&apos;s only income, using your filing status. A spouse&apos;s pay would raise the tax on both sides. Your
        pension here is after your survivor option{pension.plop.lumpSum > 0 ? ' and PLOP' : ''}, before Social Security starts.
      </Note>
      <ShowMath label="How this is figured">
        <ul>
          <li>
            Working: your FY{t.fiscalYear} pay from the Pension tab. Federal tax leaves out your RSA contribution and traditional 457(b) contributions. Alabama tax
            leaves out the 457(b) contributions but not the RSA contribution. Social Security and Medicare tax apply to all of your pay. Roth 457(b) contributions
            are taxed and then taken out.
          </li>
          <li>Retired: your first year of pension. Federal tax only.</li>
          <li>
            457(b) contributions come from the Savings and income tab. They and the health premiums are grown with inflation to {t.retirementYear}. Tax brackets
            are the 2026 ones, grown with inflation the same way.
          </li>
          <li>
            The RSA contribution&apos;s tax treatment comes from the State of Alabama&apos;s W-2 instructions for its own payroll. The City&apos;s payroll is assumed
            to work the same way. Your pay stub shows what yours does.
          </li>
        </ul>
        <p className="hint">
          Sources: SSA, Pensions, annuities and other income; IRS Topic 410, Pensions and annuities; IRS Topic 751; Ala. Admin. Code 810-3-19-.04; RSA tax
          reporting memo; Alabama State Comptroller, 2025 W-2 memo; Code of Alabama 40-18-14.1. See Rules and sources.
        </p>
      </ShowMath>
    </Section>
  );
}
