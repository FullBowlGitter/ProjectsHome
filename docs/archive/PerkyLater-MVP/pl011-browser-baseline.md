
# PL-011 real-browser baseline

Measurement script: `/workspace/perkylater-browser/rendering-budget-check.mjs`.

The script uses the exact 1,200-record fixture shape from `scripts/benchmark.mjs`, a 390×844 mobile Chromium context with device scale factor 3 and touch enabled, and loopback-only static serving. Fixture construction is excluded. Long tasks come from the Long Task API; input latency is Event Timing `duration` for real Playwright pointer/mouse/click input on the Tasks navigation control. Five repeated Tasks renders are measured after the initial render. Frame intervals and `performance.memory` are observational.

## Results

| Records | CPU throttling | Initial render | Max long task | Max input duration | Max input processing | Frame p95 / max | JS heap before / after | 100 ms budget |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1,200 | 1× | 69.9 ms | 69 ms | 56 ms | 46.3 ms | 16.8 / 66.7 ms | 3.25 / 18.29 MB | Pass |
| 1,200 | 4× | 264.4 ms | 265 ms | 264 ms | 232.8 ms | 166.6 / 250.0 ms | 3.27 / 18.29 MB | **Miss** |
| 2,400 | 1× | 124.3 ms | 124 ms | 112 ms | 98 ms | 66.7 / 116.7 ms | 4.34 / 18.78 MB | **Miss (observational larger-data run)** |

Logs:

- `/workspace/perkylater-audit-artifacts/pl011-chromium-1200-cpu1.log`
- `/workspace/perkylater-audit-artifacts/pl011-chromium-1200-cpu4.log`
- `/workspace/perkylater-audit-artifacts/pl011-chromium-2400-cpu1.log`

The Tasks HTML was approximately 1.36 MB at 1,200 records and 2.72 MB at 2,400 records. No application code was changed and no rendering rewrite was started.

## Decision accepted

The user explicitly accepted the current performance limitation rather than approving a rendering rewrite. The limitation and mandatory future-audit review are documented in `PerkyLater-MVP/README.md` under **Accepted rendering limitation**. Suggested future improvements are targeted pagination/windowing, keyed incremental DOM updates, and deferring non-urgent work while preserving search, filters, exports, focus, and the zero-dependency architecture.

Physical-device behavior remains unverified; these are headless Chromium mobile-emulation results. Future performance audits must revisit the limitation and re-measure on real mobile hardware as well as throttled Chromium.
