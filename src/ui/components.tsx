import { useEffect, useId, useState, type ReactNode } from 'react';
import type { YearMonth } from '../engine/service';

export type Who = 'you' | 'spouse' | 'beneficiary';

/** A small text label so the You / Spouse color coding never relies on color alone. */
export function WhoBadge({ who }: { who: Who }) {
  return <span className={`who-badge who-${who}`}>{who === 'you' ? 'You' : who === 'spouse' ? 'Spouse' : 'Beneficiary'}</span>;
}

/**
 * Open or closed, per section, while the page is open. Kept in memory only (nothing is saved), so switching tabs keeps
 * a section the way the user left it. A choice is forgotten when the section's "doesn't apply" state changes.
 */
const sectionState = new Map<string, { open: boolean; notApplicable: boolean }>();
const sectionOpeners = new Map<string, () => void>();

/** Opens the collapsed section that holds `el`, so it can be shown and focused. */
export function openSectionContaining(el: Element | null) {
  const key = el?.closest('section[data-section]')?.getAttribute('data-section');
  if (key) sectionOpeners.get(key)?.();
}

/**
 * A card with a heading. Every section can be collapsed with the button in its heading. When `notApplicable` is set
 * (a short reason, such as "You're not taking a PLOP"), the section starts collapsed and shows the reason instead.
 */
export function Section({ title, children, id, who, notApplicable }: { title: string; children: ReactNode; id?: string; who?: Who; notApplicable?: string }) {
  const hid = id ?? title.replace(/\W+/g, '-');
  const na = !!notApplicable;
  const saved = sectionState.get(hid);
  const [open, setOpenState] = useState(saved && saved.notApplicable === na ? saved.open : !na);
  const setOpen = (o: boolean) => {
    sectionState.set(hid, { open: o, notApplicable: na });
    setOpenState(o);
  };
  // When the section starts or stops applying, go back to the default: closed if it doesn't apply, open if it does.
  useEffect(() => {
    const s = sectionState.get(hid);
    if (s && s.notApplicable !== na) {
      sectionState.delete(hid);
      setOpenState(!na);
    }
  }, [hid, na]);
  useEffect(() => {
    sectionOpeners.set(hid, () => setOpen(true));
    return () => {
      sectionOpeners.delete(hid);
    };
  });
  const bodyId = `${hid}-body`;
  return (
    <section className={`card${who ? ` who-${who}` : ''}${open ? '' : ' collapsed'}`} aria-labelledby={hid} data-section={hid}>
      <h2 id={hid} className="card-head">
        <button type="button" className="card-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
          <span className="chevron" aria-hidden="true" />
          {who && <WhoBadge who={who} />}
          <span className="card-title">{title}</span>
          {na && <span className="na-chip">Doesn't apply</span>}
        </button>
      </h2>
      {!open && notApplicable && <p className="na-reason">{notApplicable} Open this section to change it.</p>}
      <div id={bodyId} className="card-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

export function KeyNumber({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className={`key ${tone ?? ''}`}>
      <div className="key-label">{label}</div>
      <div className="key-value">{value}</div>
      {sub && <div className="key-sub">{sub}</div>}
      <div className="estimate-tag">Estimate</div>
    </div>
  );
}

export function Assumptions({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <details className="assumptions">
      <summary>Assumptions behind this result</summary>
      <dl>
        {items.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function ShowMath({ children, label }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="math">
      <button type="button" className="link-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {label ?? (open ? 'Hide the math' : 'Show the math')}
      </button>
      {open && (
        <div id={id} className="math-body">
          {children}
        </div>
      )}
    </div>
  );
}

export function Note({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'warn' }) {
  return (
    <p className={`note ${kind}`} role={kind === 'warn' ? 'alert' : undefined}>
      {children}
    </p>
  );
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  /** A fixed id, so another screen can move focus to this field. */
  id?: string;
  children: (id: string, describedBy?: string) => ReactNode;
}

export function Field({ label, hint, id: fixedId, children }: FieldProps) {
  const autoId = useId();
  const id = fixedId ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, hintId)}
      {hint && (
        <div className="hint" id={hintId}>
          {hint}
        </div>
      )}
    </div>
  );
}

/** Reads what the user typed. Commas and spaces are allowed ("50,000"). Returns NaN when it isn't a number. */
export function parseNumber(text: string): number {
  const t = text.replace(/[,\s$%]/g, '');
  if (t === '' || !/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  return Number(t);
}

const fmtLimit = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2, useGrouping: Math.abs(n) >= 10000 });

/**
 * Keeps what the user typed, so a number can be cleared or typed over without snapping back. A value reaches the
 * scenario only when it is a number within min and max. While the box is blank or out of range, the scenario keeps
 * the last good value, and the message says so. Optional fields count a blank as 0 and say that instead.
 */
function useNumberDraft({ value, onChange, min, max, required, display, prefix = '', suffix = '', onClear, blankNote }: { value: number; onChange: (v: number) => void; min?: number; max?: number; required: boolean; display?: (v: number) => string; prefix?: string; suffix?: string; onClear?: () => void; blankNote?: string }) {
  const show = (v: number) => (Number.isFinite(v) ? (display ? display(v) : String(v)) : '');
  const [draft, setDraft] = useState(() => show(value));
  // A half-typed number ("20" on the way to "2008") is only called out of range once the user leaves the box.
  const [editing, setEditing] = useState(false);
  // When the value changes from elsewhere (an import, a preset, a rounded entry), show it, unless the box already says it.
  useEffect(() => {
    setDraft((d) => (parseNumber(d) === value ? d : show(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const parsed = parseNumber(draft);
  const blank = draft.trim() === '';
  let error: string | null = null;
  let note: string | null = null;
  const last = show(value);
  const keeps = last !== '' ? ` Until then, estimates use the last value you entered (${prefix}${last}${suffix === '%' ? '%' : suffix ? ` ${suffix}` : ''}).` : '';
  const blankIsZero = !required && (onClear !== undefined || min === undefined || min <= 0);
  if (blank) {
    if (blankIsZero) note = blankNote === undefined ? 'Left blank, this counts as 0.' : blankNote || null;
    else error = `Required. Enter a number.${keeps}`;
  } else if (editing) {
    // Wait until the user leaves the box.
  } else if (!Number.isFinite(parsed)) {
    error = `Enter a number.${keeps}`;
  } else if ((min !== undefined && parsed < min) || (max !== undefined && parsed > max)) {
    const range = min !== undefined && max !== undefined ? `from ${fmtLimit(min)} to ${fmtLimit(max)}` : min !== undefined ? `of ${fmtLimit(min)} or more` : `of ${fmtLimit(max!)} or less`;
    error = `Enter a number ${range}.${keeps}`;
  }

  const commit = (text: string) => {
    setDraft(text);
    setEditing(true);
    const v = parseNumber(text);
    if (text.trim() === '') {
      if (onClear) onClear();
      else if (blankIsZero) onChange(0);
      return;
    }
    if (!Number.isFinite(v)) return;
    if ((min !== undefined && v < min) || (max !== undefined && v > max)) return;
    onChange(v);
  };

  /** Arrow keys step the number, as they would in a number box. */
  const stepBy = (step: number, dir: 1 | -1) => {
    const base = Number.isFinite(parsed) ? parsed : Number.isFinite(value) ? value : (min ?? 0);
    let next = Math.round((base + dir * step) * 1e6) / 1e6;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    commit(String(next));
    setEditing(false);
  };

  const blur = () => setEditing(false);

  return { draft, commit, stepBy, blur, error, note, blank: blank && !blankIsZero };
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  min,
  max,
  step = 1,
  prefix,
  suffix,
  required = true,
  display,
  placeholder,
  onClear,
  blankNote,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: ReactNode;
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  /** Required fields flag a blank box. Optional ones count a blank as 0. */
  required?: boolean;
  display?: (v: number) => string;
  placeholder?: string;
  /** Called instead of onChange(0) when the box is cleared: a blank box means "not entered". Pass NaN as value for that. */
  onClear?: () => void;
  /** What a blank optional box means, in place of "counts as 0". An empty string shows nothing. */
  blankNote?: string;
}) {
  const d = useNumberDraft({ value, onChange, min, max, required, display, prefix, suffix, onClear, blankNote });
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const msgId = d.error || d.note ? `${id}-msg` : undefined;
  const describedBy = [msgId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${d.error ? ' invalid' : ''}`}>
      <label htmlFor={id}>
        {label}
        {d.blank && <span className="required-tag">Required</span>}
      </label>
      <div className="input-wrap">
        {prefix && <span className="affix" aria-hidden="true">{prefix}</span>}
        <input
          id={id}
          type="text"
          className="num"
          inputMode={step % 1 === 0 && (min ?? 0) >= 0 ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={d.draft}
          placeholder={placeholder}
          aria-required={required || undefined}
          aria-invalid={d.error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => d.commit(e.target.value)}
          onBlur={d.blur}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              d.stepBy(step, e.key === 'ArrowUp' ? 1 : -1);
            }
          }}
        />
        {suffix && <span className="affix" aria-hidden="true">{suffix}</span>}
      </div>
      {(d.error || d.note) && (
        <div className={d.error ? 'field-error' : 'hint'} id={msgId} role={d.error ? 'alert' : undefined}>
          {d.error ?? d.note}
        </div>
      )}
      {hint && (
        <div className="hint" id={hintId}>
          {hint}
        </div>
      )}
    </div>
  );
}

/** Percent input: stores a fraction, shows a percentage. */
export function PercentField(props: { label: string; value: number; onChange: (v: number) => void; hint?: ReactNode; step?: number; min?: number; max?: number; required?: boolean }) {
  return (
    <NumberField
      label={props.label}
      hint={props.hint}
      value={Math.round(props.value * 10000) / 100}
      step={props.step ?? 0.1}
      min={props.min}
      max={props.max}
      suffix="%"
      required={props.required ?? true}
      onChange={(v) => props.onChange(v / 100)}
    />
  );
}

/** Money input. Optional by default: a blank box counts as $0. */
export function MoneyField(props: { label: string; value: number; onChange: (v: number) => void; hint?: ReactNode; step?: number; required?: boolean; placeholder?: string; onClear?: () => void; blankNote?: string }) {
  return <NumberField {...props} prefix="$" step={props.step ?? 100} min={0} required={props.required ?? false} />;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function MonthYearField({ label, value, onChange, hint }: { label: string; value: YearMonth; onChange: (v: YearMonth) => void; hint?: ReactNode }) {
  const id = useId();
  const year = useNumberDraft({ value: value.year, onChange: (y) => onChange({ ...value, year: Math.round(y) }), min: 1930, max: 2100, required: true });
  const msgId = year.error ? `${id}-msg` : undefined;
  const hintId = hint ? `${id}-hint` : undefined;
  const describedBy = [msgId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <fieldset className={`field monthyear${year.error ? ' invalid' : ''}`}>
      <legend>
        {label}
        {year.blank && <span className="required-tag">Required</span>}
      </legend>
      <div className="row">
        <label htmlFor={`${id}-m`} className="visually-hidden">
          {label} month
        </label>
        <select id={`${id}-m`} value={value.month} onChange={(e) => onChange({ ...value, month: Number(e.target.value) })}>
          {MONTH_NAMES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-y`} className="visually-hidden">
          {label} year
        </label>
        <input
          id={`${id}-y`}
          type="text"
          className="num"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Year"
          value={year.draft}
          aria-required
          aria-invalid={year.error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => year.commit(e.target.value)}
          onBlur={year.blur}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              year.stepBy(1, e.key === 'ArrowUp' ? 1 : -1);
            }
          }}
        />
      </div>
      {year.error && (
        <div className="field-error" id={msgId} role="alert">
          {year.error.replace('Enter a number', 'Enter a year')}
        </div>
      )}
      {hint && (
        <div className="hint" id={hintId}>
          {hint}
        </div>
      )}
    </fieldset>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  id,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (v: T) => void;
  hint?: ReactNode;
  id?: string;
}) {
  return (
    <Field label={label} hint={hint} id={id}>
      {(id, describedBy) => (
        <select id={id} value={value} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value as T)}>
          {options.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="field toggle">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? `${id}-hint` : undefined} />
      <label htmlFor={id}>{label}</label>
      {hint && (
        <div className="hint" id={`${id}-hint`}>
          {hint}
        </div>
      )}
    </div>
  );
}

/** Long sentences wrap so tables fit on desktop; numbers and short labels stay on one line. */
const isProse = (c: ReactNode) => typeof c === 'string' && c.length > 24 && /\s/.test(c);

/**
 * A data table. With `stackOnPhone`, each row turns into a labelled card on narrow screens (600 px and below)
 * instead of scrolling sideways; wider screens show the normal table. Explicit ARIA roles keep the table
 * semantics for screen readers when the stacked layout changes the CSS display of the cells.
 */
export function Table({
  caption,
  head,
  rows,
  stackOnPhone = false,
}: {
  caption: string;
  head: string[];
  rows: Array<Array<ReactNode>>;
  stackOnPhone?: boolean;
}) {
  const role = (r: string) => (stackOnPhone ? r : undefined);
  return (
    <div className={stackOnPhone ? 'table-wrap stack-on-phone' : 'table-wrap'} tabIndex={0} role="region" aria-label={caption}>
      <table role={role('table')}>
        <caption>{caption}</caption>
        <thead role={role('rowgroup')}>
          <tr role={role('row')}>
            {head.map((h, i) => (
              <th key={`${i}-${h}`} scope="col" role={role('columnheader')}>
                {/* An empty corner cell still needs a name for screen readers. */}
                {h === '' ? <span className="visually-hidden">Item</span> : h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={role('rowgroup')}>
          {rows.map((r, i) => (
            <tr key={i} role={role('row')}>
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" role={role('rowheader')} className={isProse(c) ? 'wrap' : undefined}>
                    {c}
                  </th>
                ) : (
                  <td key={j} role={role('cell')} data-label={stackOnPhone ? head[j] : undefined} className={isProse(c) ? 'wrap' : undefined}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Read-only reminder of a setting made once elsewhere, with a button that takes you to it. */
export function SettingLine({ label, value, onEdit, where }: { label: string; value: string; onEdit?: () => void; where: string }) {
  return (
    <p className="setting-line">
      {label}: <strong>{value}</strong>.{' '}
      {onEdit ? (
        <button type="button" className="link-button" onClick={onEdit}>
          Change it on {where}
        </button>
      ) : (
        <>Change it on {where}.</>
      )}
    </p>
  );
}
