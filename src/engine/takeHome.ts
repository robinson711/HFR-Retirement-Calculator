// Take-home pay while working vs. in retirement.
// Many deductions stop when the paycheck becomes a pension check:
//  - RSA member contribution (Tier 1 6%, converted Tier 2 8.5%, Tier 2 7% of earnable pay).
//  - Social Security and Medicare tax: a pension is not earnings (SSA).
//  - Alabama income tax: RSA benefits are exempt for Alabama residents (Ala. Admin. Code 810-3-19-.04; RSA).
//  - 457(b) deferrals, which are optional.
// Federal income tax and insurance premiums continue. Premiums come out of pay before tax while working (IRC 125),
// but after tax from a pension.
//
// Taxes use the 2026 brackets, which the app treats as indexed to inflation. Amounts in a later year's dollars are
// brought back to today's dollars for the tax calculation and then carried forward again.
import { ruleValue } from './rules';
import { computeTax, type FilingStatus } from './tax';

export interface TakeHomeInputs {
  filing: FilingStatus;
  /** Calendar year the comparison is for (sets the senior deduction window). */
  calendarYear: number;
  /** today's dollars = amount / deflator. */
  deflator: number;
  over65Count: number;
  working: {
    /** All pay for the year. */
    gross: number;
    /** RSA member contribution for the year (contribution rate x earnable pay). */
    rsaContribution: number;
    traditional457: number;
    roth457: number;
    /** Whether the City job withholds Social Security tax. */
    socialSecurityCovered: boolean;
    /** Social Security maximum taxable earnings, already in this year's dollars. */
    socialSecurityMax: number;
    healthPremiums: number;
    /** Premiums taken out before tax (cafeteria plan, IRC 125): left out of federal, Alabama, Social Security and Medicare wages. */
    healthPretax?: boolean;
    /** Voluntary policies paid after tax (accident, cancer). */
    otherPremiums?: number;
  };
  retired: {
    /** Yearly pension after the survivor option and PLOP. */
    pension: number;
    healthPremiums: number;
    /** IRC 402(l) premium exclusion, already capped at the lesser of $3,000 or premiums (0 if not used). */
    psoExclusion: number;
    otherPremiums?: number;
  };
}

export interface TakeHomeLine {
  key: 'rsa' | 'socialSecurity' | 'medicare' | 'alabama' | 'federal' | 'traditional457' | 'roth457' | 'health' | 'voluntary';
  label: string;
  working: number;
  retired: number;
}

export interface TakeHomeResult {
  workingGross: number;
  retiredGross: number;
  lines: TakeHomeLine[];
  workingNet: number;
  retiredNet: number;
  /** Retired take-home as a share of working take-home. */
  netRatio: number;
  /** Retired gross as a share of working gross. */
  grossRatio: number;
}

export function takeHome(input: TakeHomeInputs): TakeHomeResult {
  const d = input.deflator > 0 ? input.deflator : 1;
  const w = input.working;
  const r = input.retired;

  // Working: RSA contributions and traditional 457(b) deferrals are left out of federal wages; Alabama taxes the RSA
  // contribution but not the 457(b) deferral. Social Security and Medicare apply to all pay.
  // Pre-tax insurance premiums (IRC 125) are left out of every wage base.
  const pretaxHealth = w.healthPretax ? w.healthPremiums : 0;
  const federalWages = Math.max(0, w.gross - pretaxHealth - w.rsaContribution - w.traditional457);
  const workTax = computeTax({
    filing: input.filing,
    calendarYear: input.calendarYear,
    priceLevel: d,
    over65Count: input.over65Count,
    pension: 0,
    wages: federalWages / d,
    pretaxWithdrawals: 0,
    socialSecurity: 0,
    capitalGains: 0,
    earlyWithdrawalPenaltyBase: 0,
    alabamaOnlyWages: w.rsaContribution / d,
  });
  const ficaWages = Math.max(0, w.gross - pretaxHealth);
  const ss = w.socialSecurityCovered ? Math.min(ficaWages, w.socialSecurityMax) * ruleValue<number>('tax:payroll.socialSecurityRate') : 0;
  const medicare = ficaWages * ruleValue<number>('tax:payroll.medicareRate');

  // Retired: the pension is federally taxable, Alabama exempt, and not subject to Social Security or Medicare.
  const retireTax = computeTax({
    filing: input.filing,
    calendarYear: input.calendarYear,
    priceLevel: d,
    over65Count: input.over65Count,
    pension: r.pension / d,
    wages: 0,
    pretaxWithdrawals: 0,
    socialSecurity: 0,
    capitalGains: 0,
    earlyWithdrawalPenaltyBase: 0,
    psoExclusion: r.psoExclusion / d,
  });

  const lines: TakeHomeLine[] = [
    { key: 'rsa', label: 'RSA retirement contribution', working: w.rsaContribution, retired: 0 },
    { key: 'socialSecurity', label: 'Social Security tax', working: ss, retired: 0 },
    { key: 'medicare', label: 'Medicare tax', working: medicare, retired: 0 },
    { key: 'alabama', label: 'Alabama income tax', working: workTax.alabama * d, retired: retireTax.alabama * d },
    { key: 'federal', label: 'Federal income tax', working: workTax.federal * d, retired: retireTax.federal * d },
    { key: 'traditional457', label: '457(b) traditional', working: w.traditional457, retired: 0 },
    { key: 'roth457', label: '457(b) Roth', working: w.roth457, retired: 0 },
    { key: 'health', label: 'Health, dental, vision and life insurance', working: w.healthPremiums, retired: r.healthPremiums },
    { key: 'voluntary', label: 'Accident and cancer policies', working: w.otherPremiums ?? 0, retired: r.otherPremiums ?? 0 },
  ];
  const workingNet = w.gross - lines.reduce((a, l) => a + l.working, 0);
  const retiredNet = r.pension - lines.reduce((a, l) => a + l.retired, 0);
  return {
    workingGross: w.gross,
    retiredGross: r.pension,
    lines,
    workingNet,
    retiredNet,
    netRatio: workingNet > 0 ? retiredNet / workingNet : 0,
    grossRatio: w.gross > 0 ? r.pension / w.gross : 0,
  };
}
