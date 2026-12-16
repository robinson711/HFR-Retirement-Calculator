# HFR Retirement Calculator

A browser-only retirement estimator for Huntsville Fire and Rescue members of the Retirement Systems of Alabama (RSA) Employees' Retirement System (ERS).

Every number it shows is an estimate. It is not financial, tax or legal advice. Confirm with RSA, the deferred compensation plan, the City of Huntsville benefits office and a fee-only fiduciary advisor before major decisions.

## Privacy

Everything runs in the browser. There is no backend, no account, no analytics, and the production build's Content Security Policy (`connect-src 'none'`) blocks any network request. The tutorial videos are mp4 files kept with the site in `public/videos/` and load only when the user presses Play; a YouTube or Vimeo link, if one is ever listed, loads from that host only after Play. The app asks only for month and year of birth. Saving is optional: to this device's local storage, or to a JSON file you export.

## Updating the rules each year

- **Salary schedule:** replace `src/data/salary-schedule.json` with the new public safety schedule (annual pay by grade and step) and update `fiscalYear` and `effectiveDate`. Set `colaNotInSchedule` to any raise already granted that the file does not show yet or 0 if the file includes it (0 for FY2027, which includes the 2026 COLA).
- **Rules:** `src/rules/rsa-ers.json` (RSA), `src/rules/tax.json` (federal and Alabama), `src/rules/insurance.json` (City active and retiree premiums each January, Medicare Part B/IRMAA each November) and `src/rules/sources.json`. Each rule has a value, unit, source, citation and status (`verified`, `user-confirmed` or `estimate`). The in-app "Rules and sources" page lists them all.

## Tutorial videos

The Videos tab lists the entries in `src/data/videos.json`. Each entry has a `title` (required), `description`, `url`, `length` (like `"4:30"`) and `tab` (`you`, `pension`, `savings`, `plan`, `compare`, `survivors`, `summary` or `rules`; the How to use guide then offers that video on its step). `url` can be a YouTube or Vimeo link, a file in `public/videos/` written as `videos/name.mp4`, or any other address (shown as a link). Leave `url` empty to show Coming soon. The 8 current tutorials are 1080p H.264 mp4s (about 34 MB in all); keep each file well under GitHub's 50 MB warning size, and replace a file only for a real change, because git keeps every old copy. No video player loads until the user presses Play; the Content Security Policy allows frames only from `www.youtube-nocookie.com` and `player.vimeo.com`.

## Development

```sh
npm ci
npm run dev        # local dev server
npm test           # unit tests (calculation engine)
npm run lint
npm run build      # static site in dist/
```

The calculation engine in `src/engine/` is pure TypeScript with no UI imports. Tests in `src/engine/__tests__/` cover the pension formula (including a member's real RSA estimate letter), the promotion rule, sick leave cash vs. credit, stress credit, PLOP, survivor options, the pre-eligibility death benefit, taxes and the cash flow model.

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes `dist/` to GitHub Pages.
