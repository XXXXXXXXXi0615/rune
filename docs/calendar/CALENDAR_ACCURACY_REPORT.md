# Lunartide Calendar Accuracy Phase 2

## Decision

Canonical provider is `astronomy-engine@2.1.19`, behind `SolarTermProvider`. It solves the apparent geocentric solar longitude in UTC and does not own civil-time display. Certified range is 1901–2100 with a 180-second fixture tolerance. Public calls outside that range throw `RangeError` and are `unsupported` rather than silently estimated.

## Accuracy contract

- Solar term: the UTC instant when apparent geocentric ecliptic longitude of the Sun reaches the term's 15-degree longitude.
- Fixture matrix: 12 month-defining Jie terms × 7 years (1901, 1950, 1984, 2000, 2026, 2050, 2100) = 84 cases.
- Reference: Swiss Ephemeris 2.10.03 Moshier root solve, independent of all three JavaScript candidates. This is an engineering reference, not represented as an official ephemeris publication.
- External definition/cross-check: Hong Kong Observatory's 24-term definition and 2026 almanac; CWA open-data calendar was also identified as an official cross-check source.
- Pass: absolute delta ≤ 180 seconds and no UTC-date boundary mismatch.
- Precision note: fixtures retain milliseconds for deterministic tests, but this contract does not claim sub-second astronomical truth.

## Benchmark result

| Provider | Samples | Mean absolute error | P95 | Maximum | UTC-date mismatch | Failure |
|---|---:|---:|---:|---:|---:|---:|
| Legacy 1900 minute table | 84 | 28,285.956 s | 35,422.870 s | 38,438.038 s | 20 | 0 |
| lunar-javascript 1.7.7 | 84 | 14.404 s | 94.156 s | 94.902 s | 0 | 0 |
| astronomy-engine 2.1.19 | 84 | 26.159 s | 118.102 s | 126.808 s | 0 | 0 |

The legacy implementation is rejected. Its anchor was labelled UTC despite carrying a conventional East-8 context, then accumulated approximation drift; this produced near-eight-hour errors and 20 wrong UTC dates.

Candidate A is numerically strongest in this matrix, but its JieQi values are fixed civil fields in China time: running under `TZ=UTC` and `TZ=America/New_York` yielded the same `2026-08-07 19:42:43`. That makes the instant conversion an adapter convention rather than an explicit provider contract.

Candidate B is selected because it directly returns an absolute instant, has explicit apparent-longitude search semantics, no timezone ownership, no runtime network, zero transitive dependencies, and passed all 84 fixtures within 127 seconds. The small loss in benchmark error is safely inside the 180-second contract and buys a substantially cleaner boundary model.

## 2026 anchor fixtures

- 立春: `2026-02-03T20:02:08.061Z` (`2026-02-04 04:02:08.061` Asia/Shanghai)
- 立秋: `2026-08-07T11:42:44.825Z` (`2026-08-07 19:42:44.825` Asia/Shanghai)

## Time semantics

Three concerns are separated:

1. Solar-term calculation returns an absolute UTC instant.
2. Display timezone is presentation-owned and unchanged by this phase.
3. Calendar timezone is an explicit IANA name used to derive civil year/date/hour for Ganzhi boundaries.

The default calendar timezone remains the device IANA timezone for compatibility. `Intl.DateTimeFormat(..., { timeZone })` projects instants into civil fields, including DST. Tests cover New York spring-forward and Los Angeles fall-back.

## Pillar boundaries

- Year: exact 立春 instant, tested at T−1 ms, T, T+1 ms.
- Month: exact 12 Jie instants, tested at T−1 ms, T, T+1 ms.
- Day: midnight in the requested calendar timezone.
- Hour: standard two-hour branch. 子時 is 23:00–00:59, but the day stem changes only at midnight; therefore the 子時 stem may change at 00:00 while the branch remains 子.
- True solar time: not implemented. Longitude correction and equation-of-time are intentionally outside Phase 2; adding them would be a separate calendar mode, never an invisible adjustment.

## Failure policy

- `verified`: provider result inside 1901–2100 and covered by the stated algorithm/range contract.
- `estimated`: reserved in the adapter type; not currently emitted by the canonical provider.
- `unsupported`: public request outside 1901–2100, invalid term, or non-convergent search. The API throws instead of falling back to the rejected minute table.

## Dependency and maintenance

- `astronomy-engine@2.1.19`, MIT, pinned through the package lock.
- Runtime is local and deterministic; no API key or network dependency.
- Attribution added to `THIRD_PARTY_NOTICES.md`.
- Benchmark rows and deltas are preserved in `calendar-provider-benchmark.json`.

## Scope guard

No Home, Storybook, Five Element, CLAWD, drag/resize, store schema, or shared-clock ownership was changed. Only the canonical calendar calculation seam and its tests/reports changed.
