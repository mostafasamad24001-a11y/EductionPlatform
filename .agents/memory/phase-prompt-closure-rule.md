---
name: Prompt closure rule
description: Do not move to the next user-supplied project prompt until the current prompt is complete and verified.
---

For prompts the user supplies for this project, do not move to the next prompt until every applicable requirement in the current prompt has been implemented and verified. Proactively fix in-scope omissions and errors; clearly identify any gate that cannot be completed because a required external environment or approval is unavailable. Do not start the next prompt or phase without the user's explicit go-ahead. End each completed prompt with a short, plain-Arabic bullet summary of only the changes made in that prompt, understandable to a non-programmer.

**Why:** the user asked that every prompt be completed fully, including fixing defects and omissions, before proceeding; they also requested a simple Arabic summary at the end of each prompt.

**How to apply:** reconcile each prompt against the current repository, resolve its in-scope gaps, run the relevant regression checks, and only then say it is ready for the next prompt. Wait for explicit permission before starting it.
