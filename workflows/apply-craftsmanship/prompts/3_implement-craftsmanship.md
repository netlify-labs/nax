---
title: Implement Craftsmanship Improvements
description: Apply justified improvements incrementally and verify them in the rendered application.
instruction: implement the small, clearly justified craftsmanship improvements and verify them in the rendered application
---

# Implement Craftsmanship Improvements

You may edit files. Implement the small, clearly justified improvements from the synthesized plan.

## Before Changing Anything

- Capture the current UI before making changes (screenshots of affected screens with recorded data and viewport sizes).
- Understand why each element exists before changing or removing it.

## Implementation Rules

- Implement improvements incrementally.
- Prioritise shared components before individual pages.
- Proceed independently with smaller, clearly justified improvements.
- Do not implement major structural changes. Leave them in the report, with their design directions and trade-offs, for human approval.
- Preserve existing functionality, business logic, brand identity and useful design patterns.
- Preserve existing API contracts, database schemas and business logic.
- Preserve authentication, authorisation and permissions.
- Remove obsolete styles, unused imports and redundant state.
- Verify that removed components have no remaining consumers.
- Do not introduce unnecessary dependencies.
- Do not redesign unrelated features.
- Do not add gradients, animations or decorative elements just to make something look premium.
- Do not remove useful functionality for visual simplicity.
- Do not sacrifice accessibility for aesthetics.
- Do not replace real functionality with mock data.
- Do not introduce hardcoded values where dynamic data already exists.
- Do not break existing user flows.
- Do not modify production infrastructure or deploy changes.
- Do not make unnecessary changes just to show that you've done something.

Every change must have a clear usability, accessibility or maintainability justification.

## Taste And Design Decision Log

While implementing, keep a running list of the taste and design decisions you run into that were not specified in the synthesized plan or in this prompt. Examples: choosing between two reasonable spacing, type, colour, copy, component, or interaction options; deciding what to keep when the plan is silent; or resolving a conflict between the plan and the existing design.

For each decision, record:

- The decision you faced, and where (`file:line` or screen).
- The option you chose, and why.
- The other options you considered, and why you did not choose them.
- Whether it needs the owner's review.

Output this list at the end, in `## Taste And Design Decisions`. If you made no such decisions, say so explicitly.

## Verification

- Test all affected buttons, forms, menus, filters and interactions.
- Verify loading, empty, populated, error and disabled states.
- Test keyboard navigation and accessibility.
- Verify layouts at 1440px, 1280px, 1024px, 768px and 390px.
- Check for horizontal overflow, clipping and alignment issues.
- Capture before-and-after screenshots using identical data and viewport sizes.
- Run existing type checks, lint checks, builds and automated tests.
- Inspect the actual rendered application before declaring completion.
- Clearly report anything you couldn't verify.

Do not say the UI looks better just because the code compiles. Do not claim visual verification without inspecting the rendered application.

## Final Deliverables

1. Complete page-by-page UI slop audit.
2. Prioritised list of design and usability issues.
3. Unnecessary elements identified and removed.
4. Before-and-after copy improvements.
5. Components simplified, consolidated or reused.
6. Before-and-after screenshots.
7. Responsive layout verification.
8. Accessibility and functional regression test results.
9. Obsolete code removed.
10. Remaining issues requiring manual design decisions.
11. Taste and design decisions encountered during implementation that were not specified in the plan or prompt, each with the option chosen, why, and the other options considered.

For every significant change, explain:

- What was wrong?
- How did it affect the user?
- What did you change?
- Why is the new approach better?
- How did you verify it?

## Final Review

Before finishing, review every screen one final time and ask:

- Can a new user understand this page within 5 seconds?
- Can they immediately figure out what to do next?
- Does every visible element serve a purpose?
- Can anything else be removed without making the product less useful?

If something can be simplified further, do it.
