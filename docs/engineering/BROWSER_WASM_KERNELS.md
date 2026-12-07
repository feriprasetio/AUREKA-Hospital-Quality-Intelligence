# Browser WASM kernels

The previous wasm-bindgen proposal is reconciled with the existing dependency-free aureka-engine crate.

- The default Rust ABI used by INM quality workers and Supabase Edge remains unchanged, including ordered IEEE-754 sums and SPM rollups.
- The `browser-kernels` Cargo feature adds bounded Realcost reconciliation and technical logbook evidence preview. Only scoped numeric facts cross the WASM boundary. Realcost uses the existing tolerance, missing billing behavior and source order; logbook preview never replaces server authorization or validation.
- No new dependencies. Large allocations, unavailable WASM or invalid output fall back to deterministic JavaScript. Build failures with an installed toolchain are not hidden.
- The optional browser artifact is built by `scripts/build-realcost-worker.mjs` when the target is available. Realcost stays on its optimized JS path by default because prior measurements showed JS faster; controlled benchmarks may opt in using `AUREKA_ENABLE_REALCOST_WASM=1` at build time.
- The logbook WASM preview is an available technical kernel, not a new production validation route.
- CI requires actual Rust-versus-JS results for both browser kernels and retains existing quality-engine, data, security, UI and build gates.

Release checks: run the existing CI and browser smoke tests; do not enable Realcost WASM by default until representative measurements justify it. No change to the Supabase generated kernel or RLS is required for this browser feature.
