---
name: Filtered-list pagination state
description: Keep URL-backed filters and search consistent across paginated list navigation.
---

When a list uses URL state for search and filters, changing a filter should reset pagination to the first page, while advancing or reversing pages must preserve the active search and filters.

**Why:** Reusing an offering-selection URL helper for pagination initially cleared filters on every page change, producing a query that disagreed with the selected controls.

**How to apply:** Test the complete URL/query transition for filter changes and next/previous page actions, especially when one helper handles both selection and pagination.
