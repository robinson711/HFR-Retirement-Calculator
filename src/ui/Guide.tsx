// "How to use this" guide: a short walkthrough of the eight tabs. It is text only. It adds no numbers or rules,
// collects nothing, and stores nothing: whether it starts open is read from the existing "Remember my inputs" choice.
import { useId, useState } from 'react';
import { videoForTab } from './videos';

export type GuideTab = 'you' | 'pension' | 'savings' | 'plan' | 'compare' | 'survivors' | 'summary' | 'rules';

interface Step {
  tab: GuideTab;
  title: string;
  why: string;
  todo: string[];
  tip?: string;
}

export const GUIDE_STEPS: Step[] = [
  {
    tab: 'you',
    title: 'You and your pay',
    why: 'Start here. The rest of the app is built from what you enter on this tab.',
    todo: [
      'Pick your RSA tier and enter your birth month and year. Only month and year are asked.',
      'Enter your RSA service start. The date on your RSA statement or estimate letter is best.',
      'Set your work schedule once. The whole app uses it.',
      'Pick your current grade and step, and add your usual overtime per year.',
      'Add any promotions you expect, then choose your target years of service or an exact retirement month.',
    ],
    tip: 'Know your pay for past years? Turn on "I know my pay for specific years" under Pay and type it in.',
  },
  {
    tab: 'pension',
    title: 'Pension',
    why: 'Your monthly pension, your retirement date and the choices that change them.',
    todo: [
      'Check the three numbers at the top: monthly pension, retirement date and the Maximum benefit.',
      'Under Survivor options, pick your option and enter your beneficiary’s birth month and year.',
      'Have an RSA Benefit Estimate letter? Open "Enter figures from your RSA estimate letter" and copy in the monthly amount for Maximum and each option.',
      'Set a PLOP (0 months means none), choose sick leave as cash or credit, and enter the leave hours you expect to be paid for.',
      'Look at Take-home pay to see what changes in your check when you retire.',
    ],
    tip: 'Tap "Show the math" anywhere you see it to see how a number was figured.',
  },
  {
    tab: 'savings',
    title: 'Savings and income',
    why: 'Everything besides the pension: savings, Social Security, a second job and what you plan to spend.',
    todo: [
      'Enter your 457(b) balances and yearly contributions, traditional and Roth.',
      'For each other account, enter it or switch on "I don’t have this account".',
      'Set up Social Security, and a second job if you plan one.',
      'Enter your yearly spending in retirement, health costs and any mortgage.',
      'Under Assumptions, pick a preset and set Plan to age.',
    ],
  },
  {
    tab: 'plan',
    title: 'Plan',
    why: 'Whether your savings last. There is nothing to enter here.',
    todo: [
      'Read the chance your savings last and the most you can spend each year.',
      'The charts show where your income comes from and how your savings change by age.',
      'Not happy with the result? Go back and change spending, retirement date or savings.',
    ],
  },
  {
    tab: 'compare',
    title: 'Compare',
    why: 'Side-by-side choices. Each card changes one thing and keeps the rest of your plan the same.',
    todo: [
      'Each card says which choice is best for spending and by about how much.',
      'Cards cover retiring a year earlier with sick leave credit, sick leave cash vs. credit, PLOP, survivor options and your 457(b) mix, plus a promotion if you planned one.',
      'Small differences mean the choices are close. Pick on what matters to you, not on a few hundred dollars.',
    ],
  },
  {
    tab: 'survivors',
    title: 'Survivors',
    why: 'What your beneficiary receives if you die first, before or after you retire.',
    todo: [
      'Read the top numbers: the beneficiary pension under your option, and the one-time payment before eligibility.',
      'Each row of the table is one case: still working, or retired under each RSA option.',
      'If the numbers worry you, see the life insurance gap under Pension, "If you die before you can retire".',
    ],
  },
  {
    tab: 'summary',
    title: 'Summary',
    why: 'Your whole estimate on one page.',
    todo: ['Tap "Print or save as PDF" to keep a copy or take it to a meeting with RSA, the City or an advisor.'],
  },
  {
    tab: 'rules',
    title: 'Rules and sources',
    why: 'Every rule the app uses, where it came from and how sure it is.',
    todo: [
      'Each rule is marked Verified, Confirmed by a member, or Estimate.',
      'Check any rule marked Estimate with RSA or the City before you rely on a result that depends on it.',
    ],
  },
];

export function Guide({
  tab,
  onGo,
  onVideos,
  startOpen,
  hidden,
}: {
  tab: GuideTab;
  onGo: (tab: GuideTab) => void;
  onVideos: (index?: number) => void;
  startOpen: boolean;
  hidden?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const bodyId = useId();
  const i = Math.max(0, GUIDE_STEPS.findIndex((s) => s.tab === tab));
  const step = GUIDE_STEPS[i]!;
  const prev = GUIDE_STEPS[i - 1];
  const next = GUIDE_STEPS[i + 1];
  const stepVideo = videoForTab(step.tab);
  return (
    <aside className={`guide no-print${open ? ' open' : ''}`} aria-label="How to use this estimator" hidden={hidden}>
      <button type="button" className="guide-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
        <span className="chevron" aria-hidden="true" />
        <span className="guide-toggle-title">How to use this estimator</span>
        <span className="guide-toggle-step">
          Step {i + 1} of {GUIDE_STEPS.length}: {step.title}
        </span>
      </button>
      <div id={bodyId} className="guide-body" hidden={!open}>
        {i === 0 && (
          <p className="guide-intro">
            Go through the tabs in order, left to right. Fill in what you know; the defaults stand in for the rest. Numbers at the top of the page update as you
            type. Everything stays on this device, and every result is an estimate.
          </p>
        )}
        <h2 className="guide-step-title">
          Step {i + 1}: {step.title}
        </h2>
        <p className="guide-why">{step.why}</p>
        <ol className="guide-todo">
          {step.todo.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        {step.tip && <p className="guide-tip">{step.tip}</p>}
        {stepVideo >= 0 && (
          <p className="guide-video">
            <button type="button" className="link-button" onClick={() => onVideos(stepVideo)}>
              <span aria-hidden="true">▶ </span>Watch the video for this step
            </button>
          </p>
        )}
        <div className="guide-nav">
          {prev && (
            <button type="button" className="button secondary" onClick={() => onGo(prev.tab)}>
              <span aria-hidden="true">← </span>Back: {prev.title}
            </button>
          )}
          {next ? (
            <button type="button" className="button" onClick={() => onGo(next.tab)}>
              Next: {next.title}
              <span aria-hidden="true"> →</span>
            </button>
          ) : (
            <button type="button" className="button" onClick={() => setOpen(false)}>
              Done: hide this guide
            </button>
          )}
        </div>
        <p className="hint guide-hide">
          You can close this guide with its heading and open it again any time. Prefer to watch?{' '}
          <button type="button" className="link-button" onClick={() => onVideos()}>
            See the video tutorials
          </button>
          .
        </p>
      </div>
    </aside>
  );
}
