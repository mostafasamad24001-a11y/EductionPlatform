---
name: Localized error copy
description: Keep API validation and transport errors in the active UI language without exposing raw server messages.
---

Translate errors through stable, safe categories before rendering. Resolve known feature error codes before generic HTTP-status fallbacks so distinct domain outcomes remain distinct. Preserve field highlighting and allowlisted field paths; map known validation semantics such as required or duplicate values to localized copy, and use a localized generic field message for unknown server wording.

**Why:** API error strings may be English even when the user selected Arabic, and status-only fallbacks can erase useful domain distinctions; raw server copy should not bypass localization.

**How to apply:** Use this rule for form and download error paths that consume API responses. Keep English and Arabic resources in parity and test status, validation, and network cases.
