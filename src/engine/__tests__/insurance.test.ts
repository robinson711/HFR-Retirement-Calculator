import { activePremiums, defaultInsurance, familyOnCityEstimate, irmaa, medicarePremiums, psoEligibleMonthly, retireePremiums, sumMonthly, voluntaryPremiums } from '../insurance';

const m = (lines: ReturnType<typeof activePremiums>, key: string) => lines.find((l) => l.key === key)?.monthly ?? 0;

describe('City insurance, working vs. retired', () => {
  const c = defaultInsurance(); // PPO you + spouse, wellness, non-tobacco, dental and vision you + 1, keep life

  it('turns bi-weekly active premiums into monthly (x 26 / 12), matching the pay stub', () => {
    const a = activePremiums(c);
    expect(m(a, 'medical')).toBeCloseTo((117.8 * 26) / 12, 6);
    expect(m(a, 'dental')).toBeCloseTo((35.56 * 26) / 12, 6);
    expect(m(a, 'vision')).toBeCloseTo((6.27 * 26) / 12, 6);
    expect(m(a, 'life')).toBe(0);
  });
  it('uses the 2026 retiree rates', () => {
    const r = retireePremiums(c);
    expect(m(r, 'medical')).toBe(958.37);
    expect(m(r, 'dental')).toBe(80.04);
    expect(m(r, 'vision')).toBe(13.58);
    expect(m(r, 'life')).toBe(8.8);
    expect(sumMonthly(r)).toBeCloseTo(958.37 + 80.04 + 13.58 + 8.8, 6);
  });
  it('adds the Regular and tobacco surcharges', () => {
    const r = retireePremiums({ ...c, tier: 'self', wellness: false, tobacco: true });
    expect(m(r, 'medical')).toBeCloseTo(548.43, 6); // PPO Regular Tobacco on the rate sheet
    const a = activePremiums({ ...c, medical: 'hdhp', tier: 'family', wellness: false, tobacco: true });
    expect(m(a, 'medical')).toBeCloseTo((154.64 * 26) / 12, 6); // HDHP Regular Tobacco family
  });
  it('estimates family left on the City plan as tier rate minus retiree-only', () => {
    expect(familyOnCityEstimate(c)).toBeCloseTo(958.37 - 473.43, 6);
    expect(familyOnCityEstimate({ ...c, tier: 'self' })).toBe(0);
  });
  it('prices accident and cancer from the bi-weekly table', () => {
    const v = voluntaryPremiums({ ...c, accident: 'low', cancer: 'high', voluntaryTier: 'self' });
    expect(m(v, 'accident')).toBeCloseTo((5.38 * 26) / 12, 6);
    expect(m(v, 'cancer')).toBeCloseTo((13.34 * 26) / 12, 6);
    expect(psoEligibleMonthly(v)).toBe(0);
  });
});

describe('Medicare from 65', () => {
  it('finds the 2027 IRMAA band', () => {
    expect(irmaa('mfj', 224000)).toEqual({ partB: 0, partD: 0, band: 0 });
    expect(irmaa('mfj', 224001).partB).toBe(83.7);
    expect(irmaa('single', 141000).partD).toBe(15.4);
    expect(irmaa('single', 499999).partB).toBe(460.6);
    expect(irmaa('single', 500000).partB).toBe(502.4);
  });
  it('adds Part B, Medigap and Part D, plus family on the City plan and dental and vision', () => {
    const c = defaultInsurance();
    const lines = medicarePremiums(c, 'mfj', 80000);
    expect(m(lines, 'partB')).toBe(209.4);
    expect(m(lines, 'medigap')).toBe(191);
    expect(m(lines, 'partD')).toBe(41.33);
    expect(m(lines, 'familyOnCity')).toBeCloseTo(484.94, 2);
    expect(m(lines, 'dental')).toBe(80.04);
    expect(m(lines, 'medical')).toBe(0);
    // Part B is not paid from the pension, so it doesn't count toward the $3,000 exclusion.
    expect(psoEligibleMonthly(lines)).toBeCloseTo(sumMonthly(lines) - 209.4, 6);
  });
  it('uses the Advantage premium instead, with the Part D IRMAA on top', () => {
    const c = { ...defaultInsurance(), tier: 'self' as const, medicare: { ...defaultInsurance().medicare, path: 'advantage' as const, advantageMonthly: 0 } };
    const lines = medicarePremiums(c, 'single', 150000);
    expect(m(lines, 'partB')).toBeCloseTo(418.8, 6);
    expect(m(lines, 'advantage')).toBeCloseTo(39.7, 6);
    expect(lines.some((l) => l.key === 'medigap' || l.key === 'familyOnCity')).toBe(false);
  });
});
