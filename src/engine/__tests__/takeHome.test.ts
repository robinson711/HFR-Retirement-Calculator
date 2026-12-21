import { computePension, defaultInputs, takeHomeComparison } from '../model';
import { takeHome, type TakeHomeInputs } from '../takeHome';

const base: TakeHomeInputs = {
  filing: 'mfj',
  calendarYear: 2030,
  deflator: 1,
  over65Count: 0,
  working: { gross: 80000, rsaContribution: 6800, traditional457: 6000, roth457: 0, socialSecurityCovered: true, socialSecurityMax: 184500, healthPremiums: 0 },
  retired: { pension: 50000, healthPremiums: 0, psoExclusion: 0 },
};
const line = (r: ReturnType<typeof takeHome>, key: string) => r.lines.find((l) => l.key === key)!;

describe('take-home pay, working vs. retired', () => {
  it('takes RSA, Social Security, Medicare, Alabama and federal tax from pay', () => {
    const r = takeHome(base);
    // Federal wages 80,000 - 6,800 - 6,000 = 67,200; taxable 35,000 -> 2,480 + 12% x 10,200 = 3,704
    expect(line(r, 'federal').working).toBeCloseTo(3704, 2);
    // Alabama wages add back the RSA contribution: 74,000 - 3,704 - 5,000 - 3,000 = 62,296 -> 20 + 200 + 5% x 56,296
    expect(line(r, 'alabama').working).toBeCloseTo(3034.8, 2);
    expect(line(r, 'socialSecurity').working).toBeCloseTo(4960, 6);
    expect(line(r, 'medicare').working).toBeCloseTo(1160, 6);
    expect(r.workingNet).toBeCloseTo(80000 - 6800 - 4960 - 1160 - 3034.8 - 3704 - 6000, 2);
  });
  it('takes only federal tax from the pension', () => {
    const r = takeHome(base);
    for (const key of ['rsa', 'socialSecurity', 'medicare', 'alabama', 'traditional457', 'roth457']) expect(line(r, key).retired).toBe(0);
    // 50,000 - 32,200 = 17,800 at 10%
    expect(line(r, 'federal').retired).toBeCloseTo(1780, 2);
    expect(r.retiredNet).toBeCloseTo(48220, 2);
    expect(r.netRatio).toBeCloseTo(48220 / r.workingNet, 6);
  });
  it('skips Social Security tax when the job is not covered', () => {
    const r = takeHome({ ...base, working: { ...base.working, socialSecurityCovered: false } });
    expect(line(r, 'socialSecurity').working).toBe(0);
    expect(line(r, 'medicare').working).toBeCloseTo(1160, 6);
  });
  it('scales taxes with the dollars of a later year', () => {
    const later = takeHome({
      ...base,
      deflator: 2,
      working: { ...base.working, gross: 160000, rsaContribution: 13600, traditional457: 12000, socialSecurityMax: 369000 },
      retired: { ...base.retired, pension: 100000 },
    });
    const now = takeHome(base);
    expect(line(later, 'federal').working).toBeCloseTo(2 * line(now, 'federal').working, 2);
    // Alabama's brackets and deductions are not indexed, so its tax grows a little faster than prices.
    const extra = line(later, 'alabama').working - 2 * line(now, 'alabama').working;
    expect(extra).toBeCloseTo(480, 2);
    expect(later.workingNet).toBeCloseTo(2 * now.workingNet - extra, 2);
    expect(later.retiredNet).toBeCloseTo(2 * takeHome(base).retiredNet, 2);
  });
  it('applies the PSO premium exclusion to the pension only', () => {
    const r = takeHome({ ...base, retired: { pension: 50000, healthPremiums: 6000, psoExclusion: 3000 } });
    expect(line(r, 'federal').retired).toBeCloseTo(1480, 2);
    expect(line(r, 'health').retired).toBe(6000);
  });
  it('compares the last full year of pay with the first year of pension', () => {
    const inputs = defaultInputs();
    const p = computePension(inputs);
    const t = takeHomeComparison(inputs, p);
    expect(t.workingGross).toBeCloseTo(p.salary[p.salary.length - 1]!.gross, 6);
    expect(t.retiredGross).toBeCloseTo(p.finalMonthly * 12, 6);
    expect(t.netRatio).toBeGreaterThan(t.grossRatio);
    // Default: City rates, PPO you + spouse, which is entered.
    expect(t.healthEntered).toBe(true);
  });
  it('shows nothing entered when premiums are typed in and left blank', () => {
    const inputs = { ...defaultInputs(), insurance: { ...defaultInputs().insurance, source: 'manual' as const } };
    const t = takeHomeComparison(inputs, computePension(inputs));
    expect(t.healthEntered).toBe(false);
    expect(t.working).toBeNull();
  });
  it('leaves pre-tax premiums out of every wage base', () => {
    const pre = takeHome({ ...base, working: { ...base.working, healthPremiums: 3000, healthPretax: true } });
    const post = takeHome({ ...base, working: { ...base.working, healthPremiums: 3000 } });
    expect(line(pre, 'socialSecurity').working).toBeCloseTo((80000 - 3000) * 0.062, 6);
    expect(line(pre, 'medicare').working).toBeCloseTo((80000 - 3000) * 0.0145, 6);
    expect(line(pre, 'federal').working).toBeLessThan(line(post, 'federal').working);
    expect(line(pre, 'alabama').working).toBeLessThan(line(post, 'alabama').working);
    expect(pre.workingNet).toBeGreaterThan(post.workingNet);
  });
  it('takes accident and cancer policies after tax in both columns', () => {
    const r = takeHome({ ...base, working: { ...base.working, otherPremiums: 400 }, retired: { ...base.retired, otherPremiums: 400 } });
    expect(line(r, 'voluntary').working).toBe(400);
    expect(line(r, 'federal').working).toBeCloseTo(3704, 2);
    expect(r.retiredNet).toBeCloseTo(48220 - 400, 2);
  });
  it('adds a Medicare column at 65 when you retire before 65', () => {
    const inputs = defaultInputs();
    const p = computePension(inputs);
    const t = takeHomeComparison(inputs, p);
    expect(p.ageAtRetirement).toBeLessThan(65);
    expect(t.at65).not.toBeNull();
    expect(t.at65!.year).toBe(inputs.member.birth.year + 65);
    const keys = t.at65!.premiums.lines.map((l) => l.key);
    expect(keys).toContain('partB');
    expect(keys).not.toContain('medical');
    expect(keys).not.toContain('life');
  });
});
