---
name: Incremental frontend redesign
description: Apply the approved visual identity and references in scoped batches without changing existing product behavior.
---

For this education platform's visual redesign, do not implement a batch until the user supplies the approved visual identity, reference images, and batch-specific instructions. Treat repository routes, permissions, data, and workflows as the source of truth; use references for visual direction. Preserve domain behavior, and validate responsive layouts, Arabic RTL, English LTR, accessibility, performance, and existing workflows for each batch.

**Why:** the user defined a staged, reference-led redesign process for the existing product and explicitly prohibited starting screen changes before the identity and first reference batch are approved.

**How to apply:** inspect and map only the relevant existing routes and components when a batch arrives, make incremental UI changes, run the relevant checks, and report actual routes, tests, limitations, and regressions. Do not invent backend features to match a concept image.

The user rejected the first batch as visually weak: “اريد ان يكون هناك تغير واضح وان يتغير التصميم القديم تماما لا اريده وان يستبدل بالجديد”. Future batches must make substantial layout and component changes matching the approved references, not just recolor old screens.

**Why:** the user explicitly required a strong, clearly visible replacement of the old interface while preserving its functions.

**How to apply:** compare actual rendered screens to the supplied references; maintain the emerald academic identity and use coherent desktop/mobile compositions rather than relying only on global CSS overrides.

The supplied Campus brand package is the reference for the primary and Arabic logos, logo and app-icon variants, palette, typography, icons, UI components, glass surfaces, system background, academic pattern, and brand accent. Use these assets and details consistently, rather than treating the screenshots as general color inspiration or replacing the logo with an unrelated generic mark.

**Why:** the user supplied the full identity package and explicitly asked to confirm application of the identity, logo, and all its details.

**How to apply:** inspect the relevant brand sheets before each UI batch; distinguish assets already integrated from references still to be implemented. Do not claim the exact supplied logo is applied until it is actually integrated.

Treat unexpected API failures as failed visual verification even when the page has a valid heading, no overflow, and no JavaScript exception.

**Why:** a styled list error state passed layout checks while the underlying student assessment request failed. Rendering a valid error state is not evidence that the normal workflow works.

**How to apply:** inspect authenticated browser network failures alongside responsive screenshots, confirm real list/detail data loads, and distinguish expected error-state tests from unexpected live failures.
