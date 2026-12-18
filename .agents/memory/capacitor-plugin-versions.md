---
name: Capacitor plugin versions
description: Version selection for official Capacitor plugins whose major differs from Capacitor Core.
---

Capacitor plugin package majors do not always match the installed Capacitor Core major. As of October 2026, the official File Transfer plugin is `2.0.6` and accepts `@capacitor/core >=8`; Filesystem and Share use the 8.x line.

**Why:** Choosing a plugin version by matching the Core major can fail package resolution even when the official plugin supports the installed Core.

**How to apply:** Check the published version and peer dependency range for each plugin before installation; do not assume all official Capacitor plugins share a major number.
