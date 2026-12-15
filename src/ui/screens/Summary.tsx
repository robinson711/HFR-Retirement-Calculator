import { deathByYear, resolveSocialSecurity, takeHomeComparison, type ScenarioInputs, type ScenarioResult } from '../../engine/model';
import { OPTION_LABELS } from '../../engine/survivor';
import { dollars, k, monthly, pct, years, ym } from '../format';
import { Disclaimer } from '../Disclaimer';

export function Summary({ inputs, result }: { inputs: ScenarioInputs; result: ScenarioResult }) {
  const p = result.pension;
  const a = inputs.assumptions;
  const th = takeHomeComparison(inputs, p);
  const ss = resolveSocialSecurity(inputs, p).benefits;
  const preEligibility = deathByYear(inputs, p).find((d) => !d.eligible);
  return (
    <div className="stack summary">
      <div className="no-print">
        <button type="button" className="button" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      <h2>Retirement estimate summary</h2>
      <p className="hint">Every number here is an estimate. Prepared {ym(inputs.today)}.</p>
      <table className="summary-table">
        <tbody>
          <tr><th scope="row">Retirement</th><td>{ym(p.retirementDate)}, age {Math.floor(p.ageAtRetirement)}</td></tr>
          <tr><th scope="row">Service credit</th><td>{years(p.service.creditedMonths)} ({years(p.service.actualMonths)} actual, {years(p.service.sickLeaveMonths)} sick leave, {years(p.service.stressMonths)} stress credit)</td></tr>
          <tr><th scope="row">Average final salary</th><td>{dollars(p.maximum.afs)}</td></tr>
          <tr><th scope="row">Maximum monthly benefit</th><td>{monthly(p.maximum.monthly)}</td></tr>
          <tr><th scope="row">Chosen option</th><td>{OPTION_LABELS[inputs.survivor.option]}: {monthly(p.chosen.retireeMonthly)} ({p.chosen.basis === 'letter' ? 'from RSA letter' : 'estimate'})</td></tr>
          <tr><th scope="row">PLOP</th><td>{p.plop.lumpSum > 0 ? `${k(p.plop.lumpSum)} lump sum, ${monthly(p.plop.monthlyReduction)} less per month` : 'None'}</td></tr>
          <tr><th scope="row">Pension after option and PLOP</th><td>{monthly(p.finalMonthly)} a month ({k(p.finalMonthly * 12)} a year), in {p.retirementDate.year} dollars</td></tr>
          <tr><th scope="row">Take-home, first year retired</th><td>{monthly(th.retiredNet / 12)} a month after federal tax and insurance ({th.retirementYear} dollars), vs. {monthly(th.workingNet / 12)} while working</td></tr>
          <tr><th scope="row">Survivor pension</th><td>{p.survivorMonthly > 0 ? `${monthly(p.survivorMonthly)} a month` : 'None'}</td></tr>
          <tr><th scope="row">Sick leave</th><td>{inputs.sickLeave.choice === 'cash' ? `Cash, about ${k(p.sickLeave.cashAfterTax)} after tax` : `${p.sickLeaveMonthsCredited} months of service credit`}</td></tr>
          {ss.member && <tr><th scope="row">Your Social Security</th><td>{monthly(ss.member.monthly)} a month from age {ss.member.claimAge} (today&apos;s dollars, estimate)</td></tr>}
          {ss.spouse && <tr><th scope="row">Spouse Social Security</th><td>{monthly(ss.spouse.monthly)} a month from age {ss.spouse.claimAge} (today&apos;s dollars, estimate)</td></tr>}
          {preEligibility && <tr><th scope="row">If you die before eligibility</th><td>One-time payment of about {k(preEligibility.lumpSum)}, no pension{preEligibility.gap > 0 ? `; largest life insurance gap about ${k(Math.max(...deathByYear(inputs, p).map((d) => d.gap)))}` : ''}</td></tr>}
          <tr><th scope="row">Core spending planned</th><td>{k(inputs.expenses.core)} a year (today&apos;s dollars), plus health costs and the mortgage</td></tr>
          <tr><th scope="row">Chance savings last to {a.longevityAge}</th><td>{pct(result.monteCarlo.successRate, 0)}</td></tr>
          <tr><th scope="row">Sustainable core spending</th><td>{k(result.sustainable)} a year (today's dollars)</td></tr>
          <tr><th scope="row">Assumptions</th><td>Inflation {pct(a.inflation)}; stocks {pct(a.returns.stocks.mean)}, bonds {pct(a.returns.bonds.mean)}; pension COLA {pct(a.pensionCola)}; pay COLA {pct(inputs.pay.scheduleColaPct)}</td></tr>
        </tbody>
      </table>
      <Disclaimer />
    </div>
  );
}
