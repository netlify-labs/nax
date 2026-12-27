---
title: Synthesize Craftsmanship Plan
description: Merge the audits into one prioritized, page-by-page UI slop removal plan.
instruction: synthesize the craftsmanship audits into one prioritized UI slop removal plan
---

# Synthesize Craftsmanship Plan

This run is analysis-only. Do not edit files, stage files, commit, or open PRs.

Read all prior craftsmanship audits. Deduplicate by user problem and root cause (prefer the shared component over each page that uses it). Reject findings that are not tied to source code or a real user problem, and reject changes that exist only to show that something was done.

Evaluate whether each proposed change actually solves a problem. Preserve existing functionality, business logic, brand identity and useful design patterns. Understand why something exists before planning to change or remove it.

## Planning Rules

- Prioritise shared components before individual pages.
- Separate **small, clearly justified improvements** (safe to implement without approval) from **major structural changes**.
- For major redesigns, outline three structurally different design directions, explain the benefits and trade-offs of each, and mark them as requiring human approval before implementation. Do not schedule them for the implement step.
- Keep the Important Rules from the audit: no unnecessary dependencies, no unrelated redesigns, no decorative gradients/animations/elements added for "premium" feel, no removing useful functionality, no sacrificing accessibility, no mock data replacing real functionality, no hardcoded values where dynamic data exists, no broken user flows.
- Critique the plan itself and perform a second simplification pass before presenting it.
- Where the plan leaves a taste or design choice open, say so, so the implementer can record it in the taste and design decision log instead of treating it as settled.

## Output

Produce:

1. `## Consensus Summary`
2. `## Page-By-Page UI Slop Audit`
3. `## Prioritised Plan` as fenced JSON. Each item needs priority, category, page, `file:line`, what is wrong, how it affects the user, the concrete change, why the new approach is better, scope (`small` or `major-structural`), verification method, risk, and source agents.
4. `## Before-And-After Copy`
5. `## Components To Simplify, Consolidate Or Reuse`
6. `## Major Structural Changes Awaiting Approval`, with three design directions and trade-offs where a major redesign is proposed.
7. `## Verification Plan`: states to check (loading, empty, populated, error, disabled), keyboard and accessibility checks, and viewports 1440px, 1280px, 1024px, 768px and 390px.
8. `## Deferred Or Rejected Findings`, with reasons.
9. `## Instructions For Implementation`: remind the implementer to keep a running list of taste and design decisions encountered during implementation that are not specified in this plan or the prompts, and to output it at the end with the other options considered for each one.
