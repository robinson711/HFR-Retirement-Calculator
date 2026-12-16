import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { computeScenario } from '../engine/model';
import { OPTION_LABELS } from '../engine/survivor';
import { Disclaimer } from './Disclaimer';
import { Guide } from './Guide';
import { openSectionContaining } from './components';
import { k, monthly, pct, ym } from './format';
import { Compare } from './screens/Compare';
import { Pension } from './screens/Pension';
import { Plan } from './screens/Plan';
import { Rules } from './screens/Rules';
import { Savings } from './screens/Savings';
import { Summary } from './screens/Summary';
import { Survivors } from './screens/Survivors';
import { Videos } from './screens/Videos';
import { You, type Setter } from './screens/You';
import { exportJson, importJson, isSaveEnabled, useScenario } from './state';
import './styles.css';

const TABS = [
  ['you', 'You and your pay'],
  ['pension', 'Pension'],
  ['savings', 'Savings and income'],
  ['plan', 'Plan'],
  ['compare', 'Compare'],
  ['survivors', 'Survivors'],
  ['summary', 'Summary'],
  ['rules', 'Rules and sources'],
  ['videos', 'Videos'],
] as const;
type TabId = (typeof TABS)[number][0];

export function App() {
  const [save, setSave] = useState(isSaveEnabled);
  const { inputs, dispatch } = useScenario(save);
  const [tab, setTab] = useState<TabId>('you');
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(inputs);
  const result = useMemo(() => computeScenario(deferred), [deferred]);
  const stale = deferred !== inputs;
  const set: Setter = (update) => dispatch({ type: 'set', update });
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const n = TABS.length;
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % n;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next >= 0) {
      e.preventDefault();
      const id = TABS[next]![0];
      setTab(id);
      tabRefs.current[id]?.focus();
    }
  };

  // Open the Videos tab, optionally at one video (from the guide's "Watch the video for this step").
  const [video, setVideo] = useState(0);
  const goVideos = (index?: number) => {
    setTab('videos');
    if (index !== undefined) setVideo(index);
    setTimeout(() => {
      const el = document.getElementById(index === undefined ? 'panel' : 'video-player');
      el?.scrollIntoView?.({ block: 'start' });
      el?.focus();
    }, 0);
  };

  const p = result.pension;
  return (
    <>
      <a className="skip" href="#panel">
        Skip to content
      </a>
      <header className="masthead">
        <div className="masthead-inner top">
          <div className="brand">
            <div className="mark" aria-hidden="true">
              HFR
            </div>
            <div>
              <h1>HFR Retirement Estimator</h1>
              <p>For Huntsville Fire and Rescue members of RSA ERS. Runs entirely in your browser.</p>
              <p className="longevity-note">
                Estimates assume you live to age <strong>{inputs.assumptions.longevityAge}</strong>. Change it with Plan to age on Savings and income.
              </p>
            </div>
          </div>
          <div className="headline" aria-live="polite">
            <div>
              <span className="hl-label">Pension</span>
              <span className="hl-value">{monthly(p.finalMonthly)}/mo</span>
              <span className="hl-sub">
                {p.chosen.option === 'maximum' ? 'Maximum option (no survivor)' : OPTION_LABELS[p.chosen.option]}
                {p.plop.lumpSum > 0 ? ', after PLOP' : ''}, in {p.retirementDate.year} dollars
              </span>
            </div>
            <div>
              <span className="hl-label">Retire</span>
              <span className="hl-value">{ym(p.retirementDate)}</span>
            </div>
            <div>
              <span className="hl-label">Savings last</span>
              <span className="hl-value">{pct(result.monteCarlo.successRate, 0)}</span>
              <span className="hl-sub">Chance your savings last to age {inputs.assumptions.longevityAge}</span>
            </div>
            <div>
              <span className="hl-label">Can spend</span>
              <span className="hl-value">{k(result.sustainable)}/yr</span>
              <span className="hl-sub">Core spending, today&apos;s dollars (health and mortgage on top)</span>
            </div>
            <span className="estimate-tag">All estimates</span>
          </div>
        </div>
      </header>

      <div className="tabs-wrap no-print">
        <nav className="tabs" role="tablist" aria-label="Sections">
          {TABS.map(([id, label], i) => (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="panel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="app">
        {/* The guide is kept (not unmounted) on the Videos tab so its open/closed state survives. */}
        <Guide
          hidden={tab === 'videos'}
          tab={tab === 'videos' ? 'you' : tab}
          onVideos={goVideos}
          startOpen={!save}
          onGo={(id) => {
            setTab(id);
            // Show the new tab from its top, with the guide's next step in view.
            setTimeout(() => {
              document.querySelector('.guide')?.scrollIntoView?.({ block: 'start' });
              tabRefs.current[id]?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
            }, 0);
          }}
        />
        {/* role="tabpanel" isn't allowed on <main>, so the panel is a div inside it. */}
        <main className={stale ? 'stale' : ''}>
          <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={-1}>
            {tab === 'you' && <You inputs={inputs} set={set} />}
            {tab === 'pension' && (
              <Pension
                inputs={inputs}
                result={result}
                set={set}
                onEditSchedule={() => {
                  setTab('you');
                  // Wait for the You tab to render, then take the user to the setting.
                  setTimeout(() => {
                    // Open its section first in case the user collapsed it.
                    openSectionContaining(document.getElementById('work-schedule'));
                    setTimeout(() => {
                      const el = document.getElementById('work-schedule');
                      el?.scrollIntoView({ block: 'center' });
                      el?.focus();
                    }, 0);
                  }, 0);
                }}
              />
            )}
            {tab === 'savings' && <Savings inputs={inputs} result={result} set={set} onPreset={(preset) => dispatch({ type: 'preset', preset })} />}
            {tab === 'plan' && <Plan inputs={deferred} result={result} />}
            {tab === 'compare' && <Compare inputs={deferred} />}
            {tab === 'survivors' && <Survivors inputs={deferred} result={result} />}
            {tab === 'summary' && <Summary inputs={deferred} result={result} />}
            {tab === 'rules' && <Rules />}
            {tab === 'videos' && <Videos selected={video} onSelect={setVideo} onGuide={() => setTab('you')} />}
          </div>
        </main>

        <footer className="foot">
          <div className="save no-print">
            <label>
              <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Remember my inputs on this device
            </label>
            <button type="button" className="button secondary" onClick={() => exportJson(inputs)}>
              Export to a file
            </button>
            <button type="button" className="button secondary" onClick={() => fileRef.current?.click()}>
              Import a file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              aria-label="Import a scenario file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  dispatch({ type: 'replace', inputs: await importJson(f) });
                  setError(null);
                } catch (err) {
                  setError((err as Error).message);
                }
                e.target.value = '';
              }}
            />
            {error && (
              <span role="alert" className="error">
                {error}
              </span>
            )}
          </div>
          <Disclaimer />
          <p className="hint">No accounts, no tracking, and nothing is sent anywhere. Saving is optional and stays on this device.</p>
        </footer>
      </div>
    </>
  );
}
