// City of Huntsville insurance while working vs. as a retiree, and Medicare from 65.
//
// Sources: 2026 City active bi-weekly rates and 2026 retiree rates (City HR), Retirement Insurance Benefits FAQs,
// CMS 2027 Part B fact sheet and IRMAA tables, CMS 2027 Alabama landscape, MoneyGeek Alabama Medigap averages.
//  - Active premiums come out of each of 26 paychecks, before tax (per user).
//  - Retiree medical is the same plan at a much higher premium. It ends for each person at Medicare eligibility or 65.
//  - Dental and vision have no age limit. The $20,000 City life policy costs $8.80/month as a retiree and ends at 65.
//  - At 65 you move to Medicare: Part B (plus IRMAA if income is high), and either Medigap + a Part D drug plan or a
//    Medicare Advantage plan. Part A is free with 40 quarters of Medicare-taxed work.
import { ruleValue } from './rules';
import type { FilingStatus } from './tax';

export type MedicalPlan = 'ppo' | 'hdhp' | 'none';
export type MedicalTier = 'self' | 'spouse' | 'children' | 'family';
export type SmallTier = 'none' | 'self' | 'plus1' | 'family';
export type MedicarePath = 'medigap' | 'advantage';
export type AccidentOption = 'none' | 'low' | 'high';
export type CancerOption = 'none' | 'low' | 'median' | 'high';

export interface InsuranceChoices {
  /** 'city': premiums come from the City rate tables; 'manual': the user types them. */
  source: 'city' | 'manual';
  medical: MedicalPlan;
  tier: MedicalTier;
  wellness: boolean;
  tobacco: boolean;
  dental: SmallTier;
  vision: SmallTier;
  /** Keep the $20,000 City life policy as a retiree (until 65). */
  keepLife: boolean;
  /** Voluntary The Standard (formerly Allstate) policies, paid after tax. */
  accident: AccidentOption;
  cancer: CancerOption;
  voluntaryTier: MedicalTier;
  medicare: {
    path: MedicarePath;
    /** Per month, today's dollars, per person. */
    medigapMonthly: number;
    partDMonthly: number;
    advantageMonthly: number;
    /** Monthly City medical premium for family still under 65 after you move to Medicare; null = estimate. */
    familyOnCityMonthly: number | null;
  };
}

export function defaultInsurance(): InsuranceChoices {
  return {
    source: 'city',
    medical: 'ppo',
    tier: 'spouse',
    wellness: true,
    tobacco: false,
    dental: 'plus1',
    vision: 'plus1',
    keepLife: true,
    accident: 'none',
    cancer: 'none',
    voluntaryTier: 'self',
    medicare: {
      path: 'medigap',
      medigapMonthly: ruleValue<number>('insurance:medicare.medigapG'),
      partDMonthly: ruleValue<number>('insurance:medicare.partDBase'),
      advantageMonthly: ruleValue<number>('insurance:medicare.advantageAvg'),
      familyOnCityMonthly: null,
    },
  };
}

type Tiered<T extends string> = Record<T, number>;
const PERIODS = () => ruleValue<number>('insurance:city.payPeriods');
const small = (table: Tiered<'self' | 'plus1' | 'family'>, tier: SmallTier) => (tier === 'none' ? 0 : table[tier]);

export interface PremiumLine {
  key:
    | 'medical'
    | 'dental'
    | 'vision'
    | 'life'
    | 'accident'
    | 'cancer'
    | 'partB'
    | 'partD'
    | 'medigap'
    | 'advantage'
    | 'spousePartB'
    | 'spouseMedigap'
    | 'spousePartD'
    | 'spouseAdvantage'
    | 'familyOnCity';
  label: string;
  monthly: number;
}

function surcharge(c: InsuranceChoices, rule: string) {
  const s = ruleValue<{ regular: number; tobacco: number }>(rule);
  return (c.wellness ? 0 : s.regular) + (c.tobacco ? s.tobacco : 0);
}

/** Monthly premiums taken from your pay now (bi-weekly x 26 / 12). */
export function activePremiums(c: InsuranceChoices): PremiumLine[] {
  const perMonth = (biweekly: number) => (biweekly * PERIODS()) / 12;
  const med = ruleValue<Record<'ppo' | 'hdhp', Tiered<MedicalTier>>>('insurance:city.active.medical');
  const lines: PremiumLine[] = [];
  if (c.medical !== 'none') {
    const bw = med[c.medical][c.tier] + surcharge(c, 'insurance:city.active.surcharge');
    lines.push({ key: 'medical', label: 'Medical (BCBS)', monthly: perMonth(bw) });
  }
  lines.push({ key: 'dental', label: 'Dental (Delta)', monthly: perMonth(small(ruleValue('insurance:city.active.dental'), c.dental)) });
  lines.push({ key: 'vision', label: 'Vision (VSP)', monthly: perMonth(small(ruleValue('insurance:city.active.vision'), c.vision)) });
  lines.push({ key: 'life', label: '$20,000 City life', monthly: 0 });
  return lines;
}

/** Monthly retiree premiums before 65. */
export function retireePremiums(c: InsuranceChoices): PremiumLine[] {
  const med = ruleValue<Record<'ppo' | 'hdhp', Tiered<MedicalTier>>>('insurance:city.retiree.medical');
  const lines: PremiumLine[] = [];
  if (c.medical !== 'none') {
    lines.push({ key: 'medical', label: 'Medical (BCBS)', monthly: med[c.medical][c.tier] + surcharge(c, 'insurance:city.retiree.surcharge') });
  }
  lines.push({ key: 'dental', label: 'Dental (Delta)', monthly: small(ruleValue('insurance:city.retiree.dental'), c.dental) });
  lines.push({ key: 'vision', label: 'Vision (VSP)', monthly: small(ruleValue('insurance:city.retiree.vision'), c.vision) });
  lines.push({ key: 'life', label: '$20,000 City life', monthly: c.keepLife ? ruleValue<number>('insurance:city.retiree.life') : 0 });
  return lines;
}

/**
 * Estimate of the City medical premium for family still under 65 once you move to Medicare: your tier's retiree
 * rate minus the retiree-only rate. The City's FAQ says dependents can stay on if they re-enroll within 30 days;
 * the exact rate they pay is not published, so this is an estimate.
 */
export function familyOnCityEstimate(c: InsuranceChoices, spouseOnMedicare = false): number {
  if (c.medical === 'none' || c.tier === 'self') return 0;
  // A spouse who is 65 too moves to Medicare, so only children stay on the City plan.
  const tier: MedicalTier = spouseOnMedicare ? (c.tier === 'spouse' ? 'self' : c.tier === 'family' ? 'children' : c.tier) : c.tier;
  if (tier === 'self') return 0;
  const med = ruleValue<Record<'ppo' | 'hdhp', Tiered<MedicalTier>>>('insurance:city.retiree.medical')[c.medical];
  return Math.max(0, med[tier] - med.self);
}

/** Whether the coverage includes a spouse. */
export const coversSpouse = (c: InsuranceChoices) => c.medical !== 'none' && (c.tier === 'spouse' || c.tier === 'family');

export interface IrmaaBand {
  single: number | null;
  mfj: number | null;
  partB: number;
  partD: number;
}

/** IRMAA add-ons per person per month for a modified adjusted gross income (in Medicare-table dollars). */
export function irmaa(filing: FilingStatus, magi: number): { partB: number; partD: number; band: number } {
  const bands = ruleValue<IrmaaBand[]>('insurance:medicare.irmaa');
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i]!;
    const limit = filing === 'mfj' ? b.mfj : b.single;
    // CMS: each band is "less than or equal" to its limit, except the fifth, which is "less than" $500,000 / $750,000.
    if (limit === null || (i === 4 ? magi < limit : magi <= limit)) return { partB: b.partB, partD: b.partD, band: i };
  }
  const top = bands[bands.length - 1]!;
  return { partB: top.partB, partD: top.partD, band: bands.length - 1 };
}

/**
 * Monthly premiums from 65 for you, in Medicare-table (2027) dollars except the City lines, which are 2026.
 * The caller grows both with inflation. `magi` is in Medicare-table dollars.
 */
export function medicarePremiums(c: InsuranceChoices, filing: FilingStatus, magi: number, spouseOnMedicare = false): PremiumLine[] {
  const add = irmaa(filing, magi);
  const m = c.medicare;
  const partB = ruleValue<number>('insurance:medicare.partB') + add.partB;
  const lines: PremiumLine[] = [{ key: 'partB', label: 'Medicare Part B', monthly: partB }];
  if (m.path === 'medigap') {
    lines.push({ key: 'medigap', label: 'Medigap (Medicare Supplement)', monthly: m.medigapMonthly });
    lines.push({ key: 'partD', label: 'Part D drug plan', monthly: m.partDMonthly + add.partD });
  } else {
    lines.push({ key: 'advantage', label: 'Medicare Advantage plan', monthly: m.advantageMonthly + add.partD });
  }
  // A spouse who is 65 or older leaves City medical too and pays their own Medicare premiums, assumed to be the same
  // choices and prices. IRMAA is figured on joint income, so the same surcharge applies to each of you.
  if (spouseOnMedicare) {
    lines.push({ key: 'spousePartB', label: 'Spouse: Medicare Part B', monthly: partB });
    if (m.path === 'medigap') {
      lines.push({ key: 'spouseMedigap', label: 'Spouse: Medigap', monthly: m.medigapMonthly });
      lines.push({ key: 'spousePartD', label: 'Spouse: Part D drug plan', monthly: m.partDMonthly + add.partD });
    } else {
      lines.push({ key: 'spouseAdvantage', label: 'Spouse: Medicare Advantage plan', monthly: m.advantageMonthly + add.partD });
    }
  }
  const family = m.familyOnCityMonthly ?? familyOnCityEstimate(c, spouseOnMedicare);
  if (family > 0) lines.push({ key: 'familyOnCity', label: 'City medical for family under 65', monthly: family });
  lines.push({ key: 'dental', label: 'Dental (Delta)', monthly: small(ruleValue('insurance:city.retiree.dental'), c.dental) });
  lines.push({ key: 'vision', label: 'Vision (VSP)', monthly: small(ruleValue('insurance:city.retiree.vision'), c.vision) });
  return lines;
}

/**
 * Voluntary accident and cancer policies, per month. Paid after tax while working; the FAQ says each company offers
 * to continue the policy at group rates in retirement, so the same premium is assumed then and after 65.
 */
export function voluntaryPremiums(c: InsuranceChoices): PremiumLine[] {
  const perMonth = (biweekly: number) => (biweekly * PERIODS()) / 12;
  const acc = ruleValue<Record<'low' | 'high', Tiered<MedicalTier>>>('insurance:city.voluntary.accident');
  const can = ruleValue<Record<'low' | 'median' | 'high', Tiered<MedicalTier>>>('insurance:city.voluntary.cancer');
  const lines: PremiumLine[] = [];
  if (c.accident !== 'none') lines.push({ key: 'accident', label: 'Off-the-job accident (The Standard)', monthly: perMonth(acc[c.accident][c.voluntaryTier]) });
  if (c.cancer !== 'none') lines.push({ key: 'cancer', label: 'Cancer (The Standard)', monthly: perMonth(can[c.cancer][c.voluntaryTier]) });
  return lines;
}

export const sumMonthly = (lines: PremiumLine[]) => lines.reduce((a, l) => a + l.monthly, 0);

/**
 * Premiums that can count toward the $3,000 retired public safety officer exclusion: health, dental, vision or
 * long-term care, paid from the pension or 457(b) or by you (direct payment isn't required after 2022). Part B is left out to be safe,
 * and life, accident and cancer policies aren't health insurance, so they are left out.
 */
export function psoEligibleMonthly(lines: PremiumLine[]): number {
  return lines.filter((l) => !['partB', 'spousePartB', 'life', 'accident', 'cancer'].includes(l.key)).reduce((a, l) => a + l.monthly, 0);
}
