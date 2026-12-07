# Quality worker and optional Rust numeric kernel

Dashboard and Hasil Capaian run the same canonical indicator engine in a short-lived local Web Worker. Hasil Capaian requests both internal and formal results; Dashboard requests only internal. The Edge publication calculator remains the canonical TypeScript engine with no browser cache or Wasm dependency. Requests terminate on navigation/deadline. No new network recipient, persistent clinical cache, schema or role changes.

`crates/aureka-engine` is a dependency-free Rust numeric kernel for large ordered observation sums (IEEE-754 order retained, no rounding changes). Small arrays and missing/unavailable Wasm use JS. Rust is not a rewrite of the clinical rules. The build explicitly falls back when the Wasm toolchain is unavailable; if installed compilation fails it fails the build. PR CI installs the target, runs native tests and checks Wasm/JS parity. The Realcost import worker is unchanged; server-side logbook validation remains authoritative. Full Rust clinical port and production performance measurement are not certified by this increment.

No performance claim from toolchain use alone: worker transfer overhead and actual device timings require representative measurement. Roll back by reverting this PR; no database migration.

## Follow-up performance evidence
Service-date parsing is memoized within a single profile-set calculation; scope, date priority, rounding and status rules remain canonical and both Edge copies remain identical. Realcost import uses the shared reconciliation-only path instead of computing unused dashboard rankings and percentiles. The complete dashboard retains its original controls. Browser worker lifecycle tests cover cancellation, fallback and profile identity.

Run `npm run build:quality-worker` then `node --experimental-strip-types scripts/benchmark-aureka-computation.mjs` to reproduce synthetic CPU timings for 189 profiles/25,000 rows and 25,000 Realcost episodes; the benchmark asserts complete output parity. CI also measures the existing WASM kernel including memory copy. Timings are median of five samples, not production CPU/RAM/network metrics. No clinical records or credentials are read. Server authorization and formal logbook validation remain in Supabase; moving them into the browser would not be equivalent. No full Rust clinical port is asserted.
