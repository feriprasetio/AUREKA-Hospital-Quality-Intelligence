# Quality worker and optional Rust numeric kernel

Dashboard and Hasil Capaian run the same canonical indicator engine in a short-lived local Web Worker. Hasil Capaian requests both internal and formal results; Dashboard requests only internal. The Edge publication calculator remains the canonical TypeScript engine with no browser cache or Wasm dependency. Requests terminate on navigation/deadline. No new network recipient, persistent clinical cache, schema or role changes.

`crates/aureka-engine` is a dependency-free Rust numeric kernel for large ordered observation sums (IEEE-754 order retained, no rounding changes). Small arrays and missing/unavailable Wasm use JS. Rust is not a rewrite of the clinical rules. The build explicitly falls back when the Wasm toolchain is unavailable; if installed compilation fails it fails the build. PR CI installs the target, runs native tests and checks Wasm/JS parity. The Realcost import worker is unchanged; server-side logbook validation remains authoritative. Full Rust clinical port and production performance measurement are not certified by this increment.

No performance claim from toolchain use alone: worker transfer overhead and actual device timings require representative measurement. Roll back by reverting this PR; no database migration.
