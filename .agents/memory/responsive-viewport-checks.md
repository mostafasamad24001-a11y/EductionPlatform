---
name: Responsive viewport checks
description: Measure horizontal overflow against the usable layout viewport, accounting for classic scrollbars.
---

When validating horizontal overflow, compare document and body `scrollWidth` to `documentElement.clientWidth`, not `innerWidth`. Desktop Chromium's classic vertical scrollbar can reduce the usable layout width while `innerWidth` remains unchanged.

**Why:** A narrow emulated viewport passed an `innerWidth`-based check while the screenshot showed a horizontal scrollbar; a root minimum width matched `innerWidth` but exceeded the usable client area.

**How to apply:** Record both viewport values in responsive browser tests and compare all page-level scroll widths against `clientWidth`, especially at narrow widths and zoom-equivalent layouts.

For responsive filter bars, do not carry `flex-basis: 100%` plus `flex-wrap: wrap` into a column layout. Percentage basis then concerns height and can wrap controls into unintended horizontal columns, especially visible in RTL.

**Why:** A full-width segmented control escaped an otherwise correctly sized Arabic page; changing outer grid widths alone did not fix the underlying column-flex wrapping.

**How to apply:** Use a non-wrapping column with automatic basis and explicit control widths on phones. Diagnose computed child geometry and flex direction, not just ancestor width or clipping.
