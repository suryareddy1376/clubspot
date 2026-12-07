---
name: av-skill
description: Apply the AV Skill 10-pillar app and web design system modeled on best-in-class product benchmarks (Apple animations, Duolingo onboarding, Linear UI design, Pentagram typography, Muji minimalism, Airbnb search and filters, Aesop art direction, Notion dashboards, Stripe landing pages, Framer micro-interactions). Use whenever the user invokes "AV Skill", asks to design, build, or audit an app, website, landing page, dashboard, onboarding flow, search/filter experience, design system, typography hierarchy, or interactive UI prototype, or wants to apply Ryan Naghibzadeh's "Who to COPY when designing your app" principles.
---

# AV Skill

A cohesive app and web design methodology synthesized from ten world-class product benchmarks. Use it to design, build, or critique interfaces by pairing each UX problem with its strongest industry reference instead of inventing generic patterns from scratch.

## When to Use

- The user explicitly asks for "AV Skill" or references the 10-company design benchmark list.
- Designing or building a new app, web app, SaaS dashboard, landing page, onboarding flow, or search/filter interface.
- Reviewing, auditing, or upgrading an existing UI for visual polish, motion feel, typographic hierarchy, or conversion clarity.
- Translating high-level aesthetic goals (minimalist, editorial, tactile, keyboard-first) into concrete CSS tokens, layout rules, and interaction code.

## The 10-Pillar Routing Map

Match the user's surface or problem to the primary benchmark(s) below. Load `references/design-benchmarks.md` for full token values, interaction specs, and anti-patterns for each pillar.

| Domain | Benchmark | Core Principle to Apply |
| --- | --- | --- |
| Animations | Apple | Purposeful, interruptible spring physics tied to user gestures; brief, precise feedback; full reduced-motion support. |
| Onboarding | Duolingo | Gradual engagement: deliver core product value before signup, capture goals/level naturally, and distribute tips contextually. |
| UI Design | Linear | Near-black canvas (`#010102`), 4-step surface ladder, crisp hairline borders, single chromatic accent, tight optical alignment. |
| Typography | Pentagram | Content-first hierarchy, unmistakable 3-tier scale/weight contrast, grid rigor, and expressive type as structure. |
| Minimalism | Muji | Emptiness (`ku`) over mere simplicity: strip decorative chrome so generous negative space invites the user's own content. |
| Search & Filters | Airbnb | Progressive disclosure: compact primary pill bar (Where/When/Who), quiet icon category strip, rich browse-without-clicking cards. |
| Art Direction | Aesop | Understated editorial luxury: warm organic neutrals, classical serif + utilitarian sans pairing, numbered grids, sensory imagery. |
| Dashboards | Notion | Calm blank-canvas workspace, modular interchangeable blocks, linked multi-view data, and progressive complexity. |
| Landing Pages | Stripe | High-contrast navy/white clarity, single brand voltage with atmospheric mesh gradients, neo-grotesque type, live interactive demos. |
| Micro-interactions | Framer | Velocity-preserving springs (`transform`/`opacity` only at 60fps), shared-element `layoutId` morphs, snappy sub-200ms hover/press states. |

## Steps

1. **Identify the active pillars.**
   Determine which 1 to 3 pillars dominate the user's request (for example: Stripe + Framer + Pentagram for a SaaS landing page; Linear + Notion + Apple for a productivity workspace; Aesop + Muji + Pentagram for an editorial brand site). Avoid mixing conflicting visual aesthetics (such as Linear's dark near-black canvas with Aesop's warm cream editorial palette) unless the user asks for distinct themes.

2. **Load the detailed benchmark specs.**
   Read `references/design-benchmarks.md` to pull the exact design tokens, layout geometry, UX mechanics, and code patterns for the selected pillars.

3. **Establish the foundation first (Space, Type, Color).**
   - Set a disciplined spacing scale (4px or 8px base unit) and generous negative space (Muji).
   - Define a 3-tier typographic hierarchy from content importance before picking decorative elements (Pentagram).
   - Lock the surface ladder and reserve one primary accent color for high-intent actions (Linear / Stripe / Airbnb).

4. **Structure the interaction flow.**
   - Apply progressive disclosure so first-time users see only essential choices, revealing advanced controls on demand (Airbnb / Notion).
   - If designing first-run flows, let users experience core value before gating behind account creation (Duolingo).
   - Keep browse cards self-sufficient with key metadata and clean imagery rather than heavy borders or drop shadows (Airbnb).

5. **Layer purposeful motion and micro-interactions.**
   - Use spring physics that preserve velocity on mid-flight interruption rather than rigid linear transitions (Apple / Framer).
   - Restrict animations to GPU-composited `transform` and `opacity` properties to hold 60fps.
   - Match hover/reveal content dimensions to prevent layout shift, and keep text/button feedback under 200ms (Framer).
   - Implement `@media (prefers-reduced-motion: reduce)` fallbacks that replace spatial motion with subtle opacity fades (Apple / Framer).

6. **Verify against the AV Quality Checklist.**
   Before delivering code, mockups, or a critique, verify every item:

   - Hierarchy: Can a viewer tell the single most important element within 2 seconds?
   - Restraint: Is there at most one primary accent color competing for attention per viewport?
   - Surface depth: Do surface elevation, whitespace, and hairline borders carry hierarchy instead of heavy shadows?
   - Progressive disclosure: Are secondary filters, settings, or tutorials tucked out of the initial view?
   - Motion safety: Are transitions GPU-composited (`transform`/`opacity`) with `prefers-reduced-motion` support?
   - Contrast: Do all text/surface pairs meet WCAG AA contrast (at least 4.5:1 for body text, 3:1 for large text/UI)?

## Gotchas

- **Kitchen-sink blending:** Do not force all 10 benchmarks into one screen. Pick one visual tone (Linear dark, Stripe crisp light, or Aesop warm editorial) and layer behavioral pillars (Duolingo onboarding, Airbnb search, Notion modularity, Apple/Framer motion) on top.
- **True black (`#000000`) traps:** On dark UIs, pure black kills surface elevation. Use near-black floors (`#010102` or `#0a0a0c`) with stepped charcoal surfaces and subtle hairlines.
- **Duration-only animation stiffness:** Hardcoded cubic-bezier durations snap awkwardly when interrupted. Prefer physics springs (`stiffness`, `damping`, `mass`) for interactive elements.
- **Front-loaded onboarding friction:** Never block a user with a 5-field signup form or multi-slide product tour before they try the core interaction.
- **Over-styled cards:** Wrapping every grid item in thick borders and heavy shadows adds visual noise. Let whitespace, alignment, and crisp imagery define boundaries.
