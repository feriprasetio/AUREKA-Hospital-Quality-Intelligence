# UI release evidence — six-theme verification

The primary workspace smoke matrix covers 12 destinations × 3 theme families × 2 appearances × 4 viewports (1440, 820, 390, 320 CSS px), totaling 288 cases. Each case checks overflow, clipped controls, header geometry, selected theme/mode, and computed canvas/header colors against the active semantic tokens. Screenshots are retained at desktop and phone sizes. Existing clinical, permissions, data and authentication checks remain in the suite.

The synthetic Chromium artifact includes theme-matrix.json with per-case navigation readiness and aggregate CDP layout/script metrics. These measurements include test harness overhead and mocked data; they are not real-user latency, field Core Web Vitals, or an independent visual review. CSS rule usage only identifies observed coverage in this run; it does not authorize deleting rules used by unvisited subpages, dialogs, roles or interaction states.

The static export verifier records exact emitted CSS asset totals and independent gzip/Brotli compression sizes. These are build metrics, not measured network transfer. A future performance comparison must use the same build configuration, browser, fixture and runner. Do not claim maximal performance or zero CSS conflicts solely from passing this matrix.
