# Apply Craftsmanship Flow

Audits the application for generic AI-generated design patterns ("UI slop"), synthesizes one prioritized page-by-page plan, then applies justified improvements and verifies them in the rendered UI.

Use this to make a product feel intentional, polished, and professionally designed: remove unnecessary copy, kill visual noise, fix layout and hierarchy, fix typography and spacing, fix interactions, and make the whole product consistent, while preserving existing functionality, business logic, brand identity, and useful design patterns.

Adapted from [@itsmeekaran's UI slop removal prompt](https://x.com/itsmeekaran/status/2136545118132011385), with a taste and design decision log inspired by [@trq212](https://x.com/trq212/status/2136923689232855137).

## Steps

| # | Step | Agents | Purpose |
|---|------|--------|---------|
| 1 | `audit` | claude, antigravity, codex | Each agent studies the product and audits copy, visual noise, layout and hierarchy, typography and spacing, interactions, and consistency. |
| 2 | `synthesize` | codex | Merges the audits into one prioritized plan, separating small justified improvements from major structural changes that need approval. |
| 3 | `implement` | codex | Applies the small, clearly justified improvements, verifies them across viewports and states, and reports the deliverables, including a log of taste and design decisions that were not in the plan, with the other options considered. |

## Run

```bash
nax apply-craftsmanship
```
