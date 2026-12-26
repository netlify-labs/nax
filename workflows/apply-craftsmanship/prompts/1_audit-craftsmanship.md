---
title: Audit UI Craftsmanship
description: Independently audit the application for generic AI-generated design patterns and craftsmanship issues.
instruction: audit the application for UI slop and craftsmanship issues across copy, visual noise, layout, typography, interactions, and consistency
---

# UI Craftsmanship Audit

Act as a senior product designer, UX engineer and frontend architect specialising in production-grade web applications.

This run is analysis-only. Do not edit files, stage files, commit, or open PRs.

Perform a comprehensive UI/UX audit of the entire application.

Inspect the actual source code, rendered pages, shared components, layouts, typography, spacing, responsiveness, interaction patterns and visual hierarchy.

The goal is to eliminate generic AI-generated design patterns and make the product feel intentional, polished and professionally designed.

Preserve existing functionality, business logic, brand identity and useful design patterns.

Do not blindly redesign everything. Understand why something exists before recommending that it change or be removed.

## Repository State

Before substantial analysis:

1. Run `git rev-parse HEAD` and compare it with the pinned SHA in Additional Context.
2. If the checkout is unrelated or more than about 5 commits away, stop and report the mismatch.
3. Run `git status --short` before finishing.

If you cannot run the app, perform static analysis and mark runtime-only checks (rendered pages, screenshots) clearly as unverified.

## Step 0 — Understand the Product and Study Good Design

Before judging anything:

- Understand what the product does.
- Understand the target audience and their primary goals.
- Identify the most important user journeys.
- Inventory all existing shared components, design tokens, and layout patterns.
- Study relevant professional design references using Mobbin or available alternatives.
- Understand why products like Linear, Stripe, Notion and Vercel feel polished.
- Identify relevant interaction patterns instead of blindly copying their aesthetics.
- Preserve the product's own visual identity.

Don't just copy Linear and call it good design.

## Step 1 — Remove Unnecessary Copy

- Remove every sentence that users don't need to complete their task.
- Eliminate repetitive headings, descriptions, subtitles and labels.
- Stop explaining features that are already self-explanatory.
- Remove unnecessary marketing copy from dashboards and functional pages.
- Use simple language that actual customers understand.
- Remove engineering terminology from customer-facing interfaces.
- Maintain consistent terminology across the entire product.
- Display the same information only once per page.
- Give every input one meaningful label.
- Remove redundant helper text unless it prevents confusion or errors.
- Replace generic button labels like "Submit" with specific actions like "Create Project".
- Remove decorative uppercase labels above headings.
- Remove unnecessary motivational messages and AI-generated filler copy.
- Move optional explanations into accessible contextual help.
- Never hide essential information inside tooltips.

The user came here to use the product, not read an essay.

## Step 2 — Kill the Visual Noise

- Remove unnecessary cards, containers and decorative sections.
- Eliminate cards inside cards.
- Remove nested borders that communicate nothing.
- Remove random gradients, background glows and excessive shadows.
- Stop using badges for every piece of information.
- Reserve badges for meaningful statuses, warnings and exceptions.
- Remove generic sparkle icons and unnecessary decorative icons.
- Keep icons only when they improve recognition or communicate an action.
- Remove meaningless statistics, counters and KPI cards.
- Remove unnecessary coloured borders and decorative accents.
- Use colour intentionally instead of using it to fill empty space.
- Hide sections that are irrelevant to the current user.
- Remove background patterns that distract from the main content.
- Avoid turning every feature into a separate bento card.
- Create useful empty states with relevant actions.
- Maintain enough visual contrast to distinguish important information.

Every single element on the screen should have a reason to exist.

## Step 3 — Fix Layout and Visual Hierarchy

- Identify the most important task on every screen.
- Make the primary action immediately obvious.
- Establish one strong visual anchor per page.
- Keep related elements close together.
- Create meaningful separation between unrelated sections.
- Position controls beside the content they affect.
- Remove excessive padding and unnecessary whitespace.
- Stop using oversized headers on functional pages.
- Use available horizontal space before truncating content.
- Remove arbitrary maximum widths that waste screen space.
- Align headings, buttons, inputs, tables and content precisely.
- Maintain consistent heights for sibling controls.
- Keep important information visible without unnecessary scrolling.
- Check whether the main content is visible on a typical 14-inch laptop.
- Prevent layout shifts during loading, hovering and selection.
- Avoid changing font weights when doing so causes elements to move.
- Ensure the interface works naturally on smaller screens.

Not every page needs to look like a landing page.

## Step 4 — Fix Typography and Spacing

- Audit every font family, font size, weight and line height.
- Establish a clear and limited typography hierarchy.
- Stop making everything bold.
- Remove unnecessarily large headings.
- Use consistent font sizes for information of equal importance.
- Improve readability and text contrast.
- Standardise spacing using existing design tokens.
- Remove arbitrary margin and padding values.
- Maintain consistent border radii across similar components.
- Stop using excessively rounded corners on every element.
- Use monospace fonts only where they make sense.
- Align numerical values consistently in tables.
- Maintain readable line lengths.
- Improve information density without making the interface feel crowded.
- Ensure typography scales properly across different screen sizes.

Good spacing isn't about adding more whitespace. It's about knowing where to put it.

## Step 5 — Fix Interactions and User Experience

- Make interactive elements obvious before hovering.
- Make navigable rows clickable across their available area.
- Preserve independent row actions and text selection.
- Maintain proper keyboard navigation and focus states.
- Display summaries before detailed information.
- Collapse unnecessarily long lists using meaningful controls.
- Use one filled primary action per view wherever possible.
- Visually distinguish primary, secondary and destructive actions.
- Never unnecessarily nest modals inside modals.
- Use drawers, inline interactions or dedicated pages where appropriate.
- Preserve relevant filters, tabs, sorting and pagination in the URL.
- Ensure refreshing the page restores the expected state.
- Use loading skeletons that accurately represent the final layout.
- Remove unnecessary loading spinners and loading flashes.
- Never display an empty state while data is still loading.
- Provide clear feedback after successful or failed actions.
- Prevent accidental duplicate submissions.
- Remove animations that delay interactions.
- Respect reduced-motion preferences.
- Ensure every interaction works on touch devices.

Animations should improve the experience, not make users wait.

## Step 6 — Make the Entire Product Consistent

- Inventory all existing shared components before proposing new ones.
- Reuse existing buttons, inputs, tables, dropdowns and dialogs.
- Identify duplicate components performing the same function.
- Consolidate unnecessary component variations.
- Fix shared component issues at their source.
- Apply improvements consistently across related pages.
- Standardise page headers, navigation and action placement.
- Maintain consistent hover, focus, disabled, selected and error states.
- Use a consistent icon library, icon size and stroke width.
- Use recognisable brand logos for integrations where appropriate.
- Preserve accessible names for icon-only controls.
- Maintain consistency between light and dark themes if supported.
- Remove charts that provide no actionable information.
- Ensure charts represent data accurately without decorative distortion.
- Handle isolated data points and single-value datasets properly.
- Avoid introducing an entirely new design system unless necessary.

Consistency doesn't mean making every page look identical.

## Important Rules

- Do not introduce unnecessary dependencies.
- Do not recommend redesigning unrelated features.
- Do not add gradients, animations or decorative elements just to make something look premium.
- Do not remove useful functionality for visual simplicity.
- Do not sacrifice accessibility for aesthetics.
- Do not replace real functionality with mock data.
- Do not introduce hardcoded values where dynamic data already exists.
- Do not break existing user flows.
- Do not claim visual verification without inspecting the rendered application.

Every recommended change must have a clear usability, accessibility or maintainability justification.

## Output

Start with `## Repository State`, then `## Product And Audience`, then `## Shared Component Inventory`, then `## Page-By-Page UI Slop Audit`.

Then `## Structured Findings` as fenced JSON:

```json
[
  {
    "id": "CRAFT-1",
    "priority": "P1",
    "category": "copy|visual-noise|layout-hierarchy|typography-spacing|interaction|consistency",
    "page": "/dashboard",
    "file": "app/dashboard/page.tsx",
    "line": 52,
    "what_is_wrong": "Dashboard opens with a marketing paragraph and three decorative KPI cards",
    "user_impact": "The primary task and action are pushed below the fold",
    "recommended_change": "Remove the paragraph and KPI cards; lead with the project list and one primary action",
    "scope": "small|major-structural",
    "risk": "Low",
    "verification": "Screenshot at 1440px and 390px with identical data"
  }
]
```

Then include:

- `## Prioritised Issues`: ranked by user impact.
- `## Copy Improvements`: before-and-after copy for each proposed rewrite.
- `## Components To Simplify, Consolidate Or Reuse`.
- `## Design References`: patterns studied and why they apply, without copying aesthetics.
- `## Major Structural Changes`: anything that would need design directions and human approval.
- `## Unverified Checks`: anything you could not inspect in the rendered application.
