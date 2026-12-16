import type { ReactNode } from 'react';
import { coversSpouse, familyOnCityEstimate, type AccidentOption, type CancerOption, type InsuranceChoices, type MedicalPlan, type MedicalTier, type MedicarePath, type PremiumLine, type SmallTier } from '../../engine/insurance';
import { takeHomeComparison, type PensionResult, type PremiumPhase, type ScenarioInputs } from '../../engine/model';
import { tierRules } from '../../engine/pension';
import { ruleValue } from '../../engine/rules';
import { KeyNumber, MoneyField, Note, Section, SelectField, ShowMath, Table, Toggle } from '../components';
import { cents, dollars, monthly, pct } from '../format';
import type { Setter } from './You';

const yr = (v: number) => (Math.abs(v) < 0.5 ? '—' : dollars(Math.round(v)));
const mo = (v: number) => (Math.abs(v) < 0.5 ? '—' : monthly(v / 12));
const permo = (v: number) => (Math.abs(v) < 0.005 ? '—' : cents(v));

const MEDICAL: Array<[MedicalPlan, string]> = [
  ['ppo', 'Blue Card PPO'],
  ['hdhp', 'High Deductible (HDHP)'],
  ['none', 'No City medical'],
];
const TIERS: Array<[MedicalTier, string]> = [
  ['self', 'Just you'],
  ['spouse', 'You + spouse'],
  ['children', 'You + child(ren)'],
  ['family', 'Family'],
];
const SMALL: Array<[SmallTier, string]> = [
  ['none', 'None'],
  ['self', 'Just you'],
  ['plus1', 'You + 1'],
  ['family', 'Family'],
];
const ACCIDENT: Array<[AccidentOption, string]> = [
  ['none', 'None'],
  ['low', 'Low option'],
  ['high', 'High option'],
];
const CANCER: Array<[CancerOption, string]> = [
  ['none', 'None'],
  ['low', 'Low option'],
  ['median', 'Median option'],
  ['high', 'High option'],
];

const ORDER: Array<PremiumLine['key']> = [
  'medical',
  'partB',
  'medigap',
  'partD',
  'advantage',
  'spousePartB',
  'spouseMedigap',
  'spousePartD',
  'spouseAdvantage',
  'familyOnCity',
  'dental',
  'vision',
  'life',
  'accident',
  'cancer',
];

/** One row per coverage line, across the phases shown (working, retired before 65, from 65). */
function premiumRows(phases: PremiumPhase[]): ReactNode[][] {
  const labels = new Map<string, string>();
  for (const p of phases) for (const l of p.lines) if (!labels.has(l.key)) labels.set(l.key, l.label);
  return ORDER.filter((key) => labels.has(key)).map((key) => [
    labels.get(key)!,
    ...phases.map((p, i) => {
      const line = p.lines.find((l) => l.key === key);
      if (!line) return (key === 'medical' || key === 'life') && i === 2 ? 'Ends' : '—';
      if (key === 'life' && line.monthly < 0.005) return i === 0 ? 'Free' : '—';
      return permo(line.monthly);
    }),
  ]);
}

/** What stops coming out of the check at retirement, insurance changes, and take-home pay now vs. retired vs. at 65. */
export function TakeHome({ inputs, pension, set }: { inputs: ScenarioInputs; pension: PensionResult; set: Setter }) {
  const t = takeHomeComparison(inputs, pension);
  const rate = tierRules(inputs.member.tier).contributionRate;
  const health = inputs.takeHome ?? { healthNowMonthly: 0, healthRetiredMonthly: 0 };
  const ins = inputs.insurance;
  const setHealth = (key: 'healthNowMonthly' | 'healthRetiredMonthly', v: number) =>
    set((s) => ({ ...s, takeHome: { ...(s.takeHome ?? { healthNowMonthly: 0, healthRetiredMonthly: 0 }), [key]: v } }));
  const setIns = (patch: Partial<InsuranceChoices>) => set((s) => ({ ...s, insurance: { ...s.insurance, ...patch } }));
  const setMedicare = (patch: Partial<InsuranceChoices['medicare']>) =>
    set((s) => ({ ...s, insurance: { ...s.insurance, medicare: { ...s.insurance.medicare, ...patch } } }));

  const at65 = t.at65;
  const lines = t.lines.filter(
    (l) => l.key === 'health' || Math.abs(l.working) >= 0.5 || Math.abs(l.retired) >= 0.5 || (at65 && Math.abs(at65.lines.find((x) => x.key === l.key)?.retired ?? 0) >= 0.5),
  );
  const stopped = t.lines.filter((l) => l.retired < 0.5 && l.working >= 0.5).reduce((a, l) => a + l.working, 0);
  const gap = t.workingNet - t.retiredNet;
  const healthLine = t.lines.find((l) => l.key === 'health')!;
  const insuranceJump = healthLine.retired - healthLine.working;
  const head = ['', 'Working', at65 ? 'Retired, before 65' : 'Retired', ...(at65 ? [`At 65 (${at65.year})`] : [])];
  const cell = (v: number, working: number) => (v >= 0.5 ? `−${yr(v)}` : working >= 0.5 ? 'Stops' : '—');

  const partB = ruleValue<number>('insurance:medicare.partB');
  const irmaaBands = ruleValue<Array<{ single: number | null; mfj: number | null; partB: number; partD: number }>>('insurance:medicare.irmaa');
  const firstIrmaa = irmaaBands[0]![inputs.filing === 'mfj' ? 'mfj' : 'single']!;
  const spouseOnMedicare = !!at65?.spouseOnMedicare;
  const familyEstimate = familyOnCityEstimate(ins, spouseOnMedicare);

  return (
    <Section title="Take-home pay: working vs. retired" who="you">
      <p className="lead">
        Your pension is smaller than your pay, but much less comes out of it. Here is your last full year of work (FY{t.fiscalYear}) next to your first year
        retired ({t.retirementYear}){at65 ? ` and the year you turn 65 and move to Medicare (${at65.year})` : ''}, all in {t.retirementYear} dollars.
      </p>
      <div className="keys">
        <KeyNumber label="Take-home while working" value={`${monthly(t.workingNet / 12)}/mo`} sub={`From ${monthly(t.workingGross / 12)}/mo gross pay`} />
        <KeyNumber label={at65 ? 'Take-home retired, before 65' : 'Take-home retired'} value={`${monthly(t.retiredNet / 12)}/mo`} sub={`From ${monthly(t.retiredGross / 12)}/mo pension`} />
        {at65 ? (
          <KeyNumber
            label="Take-home at 65"
            value={`${monthly(at65.retiredNet / 12)}/mo`}
            sub={`Insurance ${monthly(at65.premiums.monthly)}/mo on Medicare vs. ${monthly(healthLine.retired / 12)}/mo before 65`}
            tone={at65.retiredNet > t.retiredNet ? 'good' : undefined}
          />
        ) : (
          <KeyNumber
            label="Retired vs. working"
            value={pct(t.netRatio, 0)}
            sub={`of your take-home, from a pension that is ${pct(t.grossRatio, 0)} of your pay${gap > 0 ? `: about ${monthly(gap / 12)} a month less` : ''}`}
            tone={t.netRatio >= 0.8 ? 'good' : undefined}
          />
        )}
      </div>
      <p className="takehome-stops">
        About <strong>{monthly(stopped / 12)}</strong> a month that comes out of your check now stops when you retire.
        {' '}Counting federal tax and insurance too, everything taken out falls from about {monthly((t.workingGross - t.workingNet) / 12)} to{' '}
        {monthly((t.retiredGross - t.retiredNet) / 12)} a month.
        {insuranceJump >= 0.5 && (
          <>
            {' '}
            Insurance goes the other way: it costs about <strong>{monthly(insuranceJump / 12)}</strong> a month more once you retire, because the City stops
            paying most of your medical premium.
          </>
        )}
        {at65 && ` Retired take-home is ${pct(t.netRatio, 0)} of working take-home before 65.`}
      </p>

      <Table
        caption={`Take-home pay per year: FY${t.fiscalYear} pay vs. ${t.retirementYear} pension${at65 ? ` vs. ${at65.year}` : ''}`}
        head={head}
        rows={[
          ['Gross pay or pension', yr(t.workingGross), yr(t.retiredGross), ...(at65 ? [yr(at65.retiredGross)] : [])],
          ...lines.map((l) => {
            const a = at65?.lines.find((x) => x.key === l.key)?.retired ?? 0;
            if (l.key === 'health' && !t.healthEntered) return [l.label, 'Not entered', 'Not entered', ...(at65 ? [cell(a, 0)] : [])];
            return [l.label, l.working >= 0.5 ? `−${yr(l.working)}` : '—', cell(l.retired, l.working), ...(at65 ? [cell(a, l.working)] : [])];
          }),
          ['Take-home per year', yr(t.workingNet), yr(t.retiredNet), ...(at65 ? [yr(at65.retiredNet)] : [])],
          ['Take-home per month', mo(t.workingNet), mo(t.retiredNet), ...(at65 ? [mo(at65.retiredNet)] : [])],
        ]}
      />

      <h3>Your insurance</h3>
      <p>
        Pick the coverage on your pay stub. Premiums come from the City&apos;s 2026 rate sheets for active employees and retirees. Retiree medical is the same
        BCBS plan, but you pay the whole premium. Amounts in the hints below are 2026 rates; the tables grow them to {t.retirementYear} dollars.
      </p>
      <div className="row wrap">
        <SelectField
          label="Premiums"
          value={ins.source}
          options={[
            ['city', 'Use City of Huntsville 2026 rates'],
            ['manual', 'Type in my own'],
          ]}
          onChange={(source) => setIns({ source })}
        />
      </div>
      {ins.source === 'city' ? (
        <>
          <div className="row wrap">
            <SelectField label="Medical plan" value={ins.medical} options={MEDICAL} onChange={(medical) => setIns({ medical })} />
            {ins.medical !== 'none' && <SelectField label="Who is covered" value={ins.tier} options={TIERS} onChange={(tier) => setIns({ tier })} hint="MED B/TAX on your stub: $117.80 every two weeks in 2026 = PPO, you + spouse." />}
            <SelectField label="Dental" value={ins.dental} options={SMALL} onChange={(dental) => setIns({ dental })} />
            <SelectField label="Vision" value={ins.vision} options={SMALL} onChange={(vision) => setIns({ vision })} />
          </div>
          {ins.medical !== 'none' && (
            <div className="row wrap">
              <Toggle label="Wellness rate" checked={ins.wellness} onChange={(wellness) => setIns({ wellness })} hint="Earned each year through the Wellness Program, as a retiree too. Without it: $25 a month more as a retiree." />
              <Toggle label="Tobacco surcharge" checked={ins.tobacco} onChange={(tobacco) => setIns({ tobacco })} hint="Certify non-tobacco use every year to avoid it. As a retiree it adds $50 a month (2026 rate)." />
            </div>
          )}
          <div className="row wrap">
            <Toggle
              label="Keep the $20,000 City life policy"
              checked={ins.keepLife}
              onChange={(keepLife) => setIns({ keepLife })}
              hint="Free while working. As a retiree it costs $8.80 a month (2026 rate) and ends the first of the month you turn 65."
            />
          </div>
          <div className="row wrap">
            <SelectField label="Off-the-job accident (The Standard)" value={ins.accident} options={ACCIDENT} onChange={(accident) => setIns({ accident })} hint="ACC ALLST on your stub." />
            <SelectField label="Cancer (The Standard)" value={ins.cancer} options={CANCER} onChange={(cancer) => setIns({ cancer })} hint="CANCER ALLST on your stub." />
            {(ins.accident !== 'none' || ins.cancer !== 'none') && (
              <SelectField label="Accident and cancer cover" value={ins.voluntaryTier} options={TIERS} onChange={(voluntaryTier) => setIns({ voluntaryTier })} />
            )}
          </div>
          <Table
            caption="Insurance premiums per month"
            head={['', 'Working', at65 ? 'Retired, before 65' : 'Retired', ...(at65 ? ['From 65'] : [])]}
            rows={[
              ...premiumRows(
                [t.working, t.retiredPre65, at65?.premiums ?? null]
                  .filter((p): p is PremiumPhase => p !== null)
                  .map((p) => ({ ...p, lines: [...p.lines, ...t.voluntary.lines] })),
              ),
              [
                'Total per month',
                permo((t.working?.monthly ?? 0) + t.voluntary.monthly),
                permo((t.retiredPre65?.monthly ?? 0) + t.voluntary.monthly),
                ...(at65 ? [permo(at65.premiums.monthly + t.voluntary.monthly)] : []),
              ],
            ]}
          />
          <p className="hint">
            In {t.retirementYear} dollars: the 2026 rates are grown with your inflation assumption. Retiree rates are not locked in and change every January.
          </p>
        </>
      ) : (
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
      )}

      <ul>
        <li>
          <strong>Sign up before you retire.</strong> Retiree insurance has to be set up with HR Benefits before your retirement date. You can&apos;t add people or
          coverage later, and once you cancel you can&apos;t come back.
        </li>
        <li>
          <strong>You pay the companies directly.</strong> The City can&apos;t take premiums out of your pension; BCBS, Delta (through Morgan White) and VSP bill
          you. You still get the $3,000 retired firefighter tax break when you pay the bills yourself: since 2023 the premiums no longer have to be paid
          straight from your pension or 457(b) (IRS Publication 575). Having RSA (HELPS) or your Nationwide 457(b) pay them directly is optional.
        </li>
        <li>
          <strong>ALFRBP cancer and disability policy.</strong> The City pays the full cost for career firefighters and has the Enhanced plan, which covers all
          cancers ($25,000 lump sum for invasive cancer, $50,000 lifetime maximum) plus long-term disability. The policy is for active firefighters; ask HR
          whether it continues after you retire. HR&apos;s retiree FAQ says you can keep the cancer policy at the active firefighter rate if you apply within 91
          days of leaving (contact ALFRBP 30 days before you retire). Not in the totals above.
        </li>
      </ul>

      {at65 && (
        <>
          <h3>At 65: Medicare replaces City medical</h3>
          <p>
            City retiree medical ends for each person the month they become eligible for Medicare, usually at 65. Family members still under 65 can stay on the
            City plan if they re-enroll within 30 days. Dental and vision continue with no age limit. What Medicare costs you:
          </p>
          <ul>
            <li>
              <strong>Part A (hospital): usually free.</strong> You&apos;ve paid Medicare tax on your City pay, so 40 quarters of work makes it premium-free. The
              hospital deductible is {dollars(ruleValue<number>('insurance:medicare.partADeductible'))} per stay (2027).
            </li>
            <li>
              <strong>Part B (doctors): {cents(partB)} a month in 2027</strong>, per person, usually taken out of Social Security. Deductible{' '}
              {dollars(ruleValue<number>('insurance:medicare.partBDeductible'))} a year.
            </li>
            <li>
              <strong>Higher income pays more (IRMAA).</strong> If your income two years earlier was over {dollars(firstIrmaa)} (
              {inputs.filing === 'mfj' ? 'married filing jointly' : 'single'}), Part B and Part D cost more. Your pension alone{' '}
              {at65.irmaaBand === 0
                ? 'is under that, so no surcharge is figured. A spouse’s pay, 457(b) withdrawals or Social Security can push you over.'
                : `puts you in surcharge band ${at65.irmaaBand}.`}
            </li>
            <li>
              <strong>Then pick one path:</strong> a <em>Medigap</em> (Medicare Supplement) policy plus a <em>Part D</em> drug plan, or a <em>Medicare Advantage</em>{' '}
              plan that bundles hospital, doctor and usually drugs. Medigap costs more each month but lets you see any doctor who takes Medicare and leaves little
              to pay when you&apos;re sick. Advantage plans are often $0 a month on top of Part B, but use networks and have copays up to a yearly limit.
            </li>
            <li>
              <strong>Don&apos;t miss the windows.</strong> Your first chance to sign up runs from 3 months before to 3 months after the month you turn 65; late
              sign-up can mean a lifelong penalty. Medigap can&apos;t turn you down or charge more for health in the first 6 months you have Part B.
            </li>
          </ul>
          <div className="row wrap">
            <SelectField<MedicarePath>
              label="Your path at 65"
              value={ins.medicare.path}
              options={[
                ['medigap', 'Medigap + Part D drug plan'],
                ['advantage', 'Medicare Advantage'],
              ]}
              onChange={(path) => setMedicare({ path })}
            />
            {ins.medicare.path === 'medigap' ? (
              <>
                <MoneyField
                  label="Medigap premium (per month)"
                  value={ins.medicare.medigapMonthly}
                  step={5}
                  onChange={(medigapMonthly) => setMedicare({ medigapMonthly })}
                  hint="Plan G in Alabama averages about $191 a month at 65 (cheapest about $133) and goes up with age. Today's dollars."
                />
                <MoneyField
                  label="Part D drug plan (per month)"
                  value={ins.medicare.partDMonthly}
                  step={5}
                  onChange={(partDMonthly) => setMedicare({ partDMonthly })}
                  hint="2027 national base premium $41.33; Alabama plans start at $5.30. Drug costs are capped at $2,400 a year."
                />
              </>
            ) : (
              <MoneyField
                label="Advantage plan premium (per month)"
                value={ins.medicare.advantageMonthly}
                step={5}
                onChange={(advantageMonthly) => setMedicare({ advantageMonthly })}
                hint="Alabama average $7.76 in 2027; $0 plans are available. You still pay Part B."
              />
            )}
            {ins.source === 'city' && ins.medical !== 'none' && ins.tier !== 'self' && (familyEstimate > 0 || ins.medicare.familyOnCityMonthly !== null) && (
              <MoneyField
                label={spouseOnMedicare ? 'City medical for children under 65 (per month)' : 'City medical for family under 65 (per month)'}
                value={ins.medicare.familyOnCityMonthly ?? familyEstimate}
                step={10}
                onChange={(v) => setMedicare({ familyOnCityMonthly: v })}
                hint={`Estimate: the retiree rate for ${spouseOnMedicare ? 'you + children' : 'your tier'} minus the retiree-only rate (${cents(familyEstimate)}). Ask HR Benefits for the real rate.`}
              />
            )}
          </div>
          <Note>
            {spouseOnMedicare
              ? `Your spouse is 65 or older by ${at65?.year ?? ''} too, so they leave City medical and pay their own Medicare premiums. The app assumes the same path and prices as yours.`
              : inputs.filing === 'mfj' && coversSpouse(ins)
                ? 'Your spouse (the beneficiary birth date on this tab) is under 65 that year, so they stay on the City plan until they turn 65. Then they pay their own Part B and Medigap or Advantage premium, about the same as yours.'
                : 'This is for you only. A spouse who isn’t on your City coverage pays their own Part B and Medigap or Advantage premium at 65.'}{' '}
            Free, unbiased help: SHIP counselors at TARCOG, 256-830-0818.
          </Note>
        </>
      )}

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
          {inputs.psoPremiumExclusion && t.healthEntered && ' Up to $3,000 a year of health, dental and vision premiums is left out of it (retired public safety officer exclusion).'}
        </li>
        <li>
          <strong>Insurance.</strong> It comes out of your pay before tax now; as a retiree you pay it from after-tax pension, at the higher retiree rate.
        </li>
        <li>Anything else you choose to have taken out, such as dues or voluntary life. These aren&apos;t in the table.</li>
      </ul>

      <Note>
        Taxes are figured as if this were your household&apos;s only income, using your filing status. A spouse&apos;s pay would raise the tax on both sides. Your
        pension here is after your survivor option{pension.plop.lumpSum > 0 ? ' and PLOP' : ''}, before Social Security starts.
      </Note>
      <ShowMath label="How this is figured">
        <ul>
          <li>
            Working: your FY{t.fiscalYear} pay from the Pension tab. Federal tax leaves out your RSA contribution, traditional 457(b) contributions and
            insurance premiums (taken out before tax). Alabama tax leaves out the 457(b) contributions and premiums but not the RSA contribution. Social
            Security and Medicare tax apply to all pay except the premiums. Roth 457(b) contributions, and accident and cancer policies, are taken out after tax.
          </li>
          <li>Retired: your first year of pension. Federal tax only. Premiums are paid after tax.</li>
          <li>
            Active premiums are the bi-weekly rate × 26 ÷ 12. Your stub&apos;s year-to-date shows 24 checks so far this year, which fits bi-weekly pay through
            November.
          </li>
          {at65 && (
            <li>
              At 65: the same pension as your first year, so only the insurance change shows. Without COLAs its buying power falls over time; see the
              purchasing power chart on this tab.
              Medicare premiums are the 2027 figures grown with inflation; in recent years they have grown faster. IRMAA is checked against your pension only.
              Federal tax includes the extra standard deduction for 65 and older.
            </li>
          )}
          <li>
            457(b) contributions come from the Savings and income tab. They and the premiums are grown with inflation to {t.retirementYear}. Tax brackets are the
            2026 ones, grown with inflation the same way.
          </li>
          <li>
            The RSA contribution&apos;s tax treatment comes from the State of Alabama&apos;s W-2 instructions for its own payroll. The City&apos;s payroll is assumed
            to work the same way. Your pay stub shows what yours does.
          </li>
        </ul>
        <p className="hint">
          Sources: City of Huntsville 2026 active and retiree insurance rates and Retirement Insurance Benefits FAQs; CMS 2027 Medicare Parts A &amp; B premiums
          and deductibles; CMS 2027 Alabama Medicare Advantage and Part D landscape; Kiplinger 2027 Medicare costs; MoneyGeek Alabama Medigap 2026; TARCOG
          SHIP &quot;ABC&apos;s of Medicare&quot;; SSA; IRS Topic 410; IRS Topic 751; Ala. Admin. Code 810-3-19-.04; RSA HELPS FAQ. See Rules and sources.
        </p>
      </ShowMath>
    </Section>
  );
}
