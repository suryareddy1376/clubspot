# AV Skill Design Benchmarks Reference

Detailed principles, UX patterns, visual tokens, and anti-patterns for each of the 10 product benchmarks.

## 1. Animations - Apple

- **Core Philosophy:** Motion must clarify spatial relationships and respond directly to user intent, never decorate for its own sake.
- **Physics & Curves:** Default to spring animations (`response`, `dampingFraction`, `bounce`) over linear timing so movement accelerates naturally and settles without mechanical stops.
- **Spatial Continuity:** Mirror entry and exit trajectories. If a sheet slides down from the top, dismiss it upward; if a card expands from a tile, collapse it back into that tile.
- **Brevity & Precision:** Keep feedback animations short and crisp so power users are never blocked waiting for a transition to finish.
- **Input Sensitivity:** Scale motion emphasis to input fidelity (more tactile response on direct touch, subtler response on pointer/trackpad).
- **Accessibility & Multi-Sensory:** Never rely on motion alone to communicate state changes. Pair visual feedback with clear state labels, haptics, or subtle audio where appropriate, and honor `prefers-reduced-motion`.
- **Avoid:** Blocking user input during animations, inconsistent entry/exit directions, or gratuitous bounce on routine utility actions.

## 2. Onboarding - Duolingo

- **Core Philosophy:** Reverse the onboarding funnel with gradual engagement. Let users experience the core "aha" moment before asking them to create an account.
- **Goal & Motivation Capture:** Ask 1 to 2 lightweight, tap-friendly questions (goal, motivation, daily commitment) to anchor intrinsic motivation and tailor the first session.
- **Frictionless Segmentation:** Assess skill or experience level seamlessly through a quick interactive choice or micro-task rather than a formal placement test.
- **Distributed Onboarding:** Replace upfront multi-slide tutorials with contextual guidance (inline tooltips, smart empty states, progressive hints) that appear exactly when needed.
- **Emotional Feedback:** Use warm, personality-driven micro-copy and celebratory state feedback for small wins, streaks, and error recovery to lower anxiety and build daily habit loops.
- **Avoid:** Hard signup walls on screen 1, long feature carousels users skip, or generic cold error messages.

## 3. UI Design - Linear

- **Core Philosophy:** Precision software craft through extreme restraint, keyboard-first speed, and layered monochrome depth.
- **Dark-Canvas Palette:**
  - Page floor: `#010102` (near-black with faint cool cast, never `#000000`).
  - Surface elevation ladder: `#0f1011`, `#141516`, `#18191a`, `#191a1b`.
  - Hairline borders: `#23252a`, `#34343a`, `#3e3e44`.
  - Single chromatic accent: `#5e6ad2` (lavender-blue), reserved strictly for brand mark, focus rings, and one primary CTA per section.
- **Hierarchy Without Shadows:** Rely on surface-step contrast and 1px hairline borders rather than drop shadows or heavy gradients.
- **Typography & Spacing:** Use clean grotesque display/body + monospace for metadata/IDs. Apply negative letter-spacing on large headlines (e.g., `-3px` at `80px`, scaling to `0` at body size). Build on a strict `4px` spacing grid.
- **Optical Alignment & Speed:** Align icons, labels, and controls optically in dense sidebars and toolbars; expose command palettes (`Cmd+K`) and single-key shortcuts for power workflows.
- **Avoid:** Multiple competing accent colors, heavy drop shadows on dark mode, or misaligned dense lists.

## 4. Typography - Pentagram

- **Core Philosophy:** Typography is the primary architecture of meaning, not an afterthought applied after layout.
- **Content-First Ranking:** Read the copy first and ask: "If the user only reads one thing, what must it be?" Build the visual hierarchy strictly from that ranking.
- **Three-Tier Scale Discipline:** Lock a clear contrast between three roles:
  - Display/Headline: `40px-60px` web (high impact, tight leading and tracking).
  - Subhead/Section: `24px-36px` web (clear structural anchor).
  - Body: `16px-20px` web (comfortable measure, ~60-75 characters per line), with captions at `12px-14px`.
- **Six Hierarchy Variables:** Establish order intentionally using proximity/space, weight, size, size+weight pairing, restrained color, and visual punctuation (rules, numbers, uppercase kickers).
- **Conceptual Consistency:** Whether bold and architectural (Paula Scher) or restrained and strategic (Michael Bierut), choose one typographic idea that can be explained in a single sentence and apply it consistently across every screen.
- **Avoid:** More than two font families, timid size jumps (e.g., 16px body vs 18px heading), or decorating with icons/boxes when whitespace and weight contrast solve the hierarchy cleanly.

## 5. Minimalism - Muji

- **Core Philosophy:** Kenya Hara's principle of emptiness (`ku`) and plainness (`su`). Western simplicity removes clutter to declare a single function; Muji's emptiness removes ego and noise to create an open vessel that receives the user's own content and intent.
- **Generous Negative Space:** Treat whitespace as an active structural material, not wasted pixels. Give content wide margins and breathing room so mental clutter drops immediately.
- **Quiet Surfaces:** Favor natural, low-saturation neutrals, unembellished geometry, and honest materials/controls that recede into the background.
- **Functional Honesty:** Include only elements that earn their place in daily use ("what will do"). Remove decorative badges, redundant labels, and visual novelty that fatigue users over time.
- **Avoid:** Sterile, hostile minimalism that hides essential affordances, or "minimalist" layouts cluttered with trendy micro-decorations.

## 6. Search & Filters - Airbnb

- **Core Philosophy:** Make high-dimensional discovery feel effortless through two-tier progressive disclosure and rich visual browsing.
- **Primary Pill Search Bar:** Consolidate the core intent into a single floating pill bar (`Where` / `When` / `Who` or domain equivalents) with one high-contrast circular primary action button (e.g., `#FF385C`). Expand each segment cleanly on focus.
- **Secondary Quiet Filter Strip:** Place a horizontal, scrollable category icon strip below the search bar with a crisp active underline. Keep icons monochrome and quiet so they never compete with listing photography.
- **Deep Filter Modal:** Tuck complex range sliders, price histograms, and multi-select checkboxes behind a single `Filters` button with an active-count badge and live result count on the apply CTA (e.g., `Show 142 places`).
- **Browse-Without-Clicking Cards:** Design listing cards with rounded imagery (`12px-20px` radius), subtle heart/save toggle, location/title, concise metadata, rating, and price. Omit heavy card borders and drop shadows so photography and whitespace carry the grid.
- **Avoid:** Dumping 15 sidebar filters on screen at once, forcing users to open detail pages just to see basic price/rating/photos, or resetting scroll/filter state unexpectedly.

## 7. Art Direction - Aesop

- **Core Philosophy:** Understated editorial luxury built on sensory storytelling, architectural restraint, and quiet confidence.
- **Palette (Warm Organic Neutrals):**
  - Cream paper surfaces: `#EFE4D2`, `#FFFEF2`.
  - Deep amber/earth accents: `#5C2E1F`.
  - Soft black ink: `#1A1A1A` (never harsh pure black on bright white).
  - Supporting muted greige, charcoal (`#071019`), and warm stone tones.
- **Editorial Type Pairing:** Pair a refined, high-contrast classical serif for brand marks and major headlines (e.g., Optima / classical display serif) with a clean, utilitarian neo-grotesque sans-serif (e.g., Neue Helvetica) for body copy and technical metadata.
- **Print-Inspired Grid:** Use asymmetric editorial columns, varied photographic aspect ratios (portrait + landscape), structured index numbering (`/01`, `/02`), thin `1px` horizontal dividers, and generous page margins.
- **Sensory Photography:** Prioritize natural lighting, tactile textures, and calm compositions over stock graphics or aggressive motion.
- **Avoid:** Neon accents, loud popups, cramped promotional banners, or bouncy cartoon animations.

## 8. Dashboards - Notion

- **Core Philosophy:** Turn complex information systems into a calm, approachable workspace through modular blocks and progressive complexity.
- **Blank-Canvas Calm:** Greet users with clean whitespace, neutral monochrome chrome, simple typography, and collapsible navigation rather than dense KPI walls or flashing alerts.
- **Modular Building Blocks:** Treat every element (text, callouts, checklists, tables, embeds, databases) as a composable block that users can reorder, nest, or transform in place.
- **Multi-View Linked Data:** Let users switch views over the same underlying dataset (Table, Board, Timeline, List, Calendar) without duplicating data.
- **Progressive Complexity:** Keep initial actions simple (type, slash command `/`, toggle disclosure). Hide advanced formulas, filters, and properties behind contextual hover menus and expandable drawers.
- **Template-Driven Kickstarts:** Provide clean starter templates so users never face empty-page paralysis while still retaining full flexibility.
- **Avoid:** Fixed rigid enterprise layouts, exposing every power-user control on the toolbar simultaneously, or high-saturation widget clutter.

## 9. Landing Pages - Stripe

- **Core Philosophy:** Fintech and developer-grade credibility through crisp typographic hierarchy, atmospheric color craft, and live interactive product proof.
- **Palette & Surfaces:**
  - Clean white canvas (`#FFFFFF`) alternating with cool light sections (`#F6F9FC`) and deep navy dark sections (`#0A2540` / `#0D253D`).
  - Body text in legible slate (`#425466`) and muted captions (`#64748D`), separated by fine borders (`#E6EBF1`).
  - Single primary brand voltage (`#635BFF` / `#533AFD` blurple-indigo) paired with subtle cyan (`#00D4FF`) and semantic status tones (`#24B47E` success, `#CD3D64` error).
- **Atmospheric Gradient Meshes:** Use a restrained, fluid gradient mesh in the hero or key divider bands to create energy while keeping copy areas crisp and high-contrast.
- **Typography & Shape:** Set headings and body in a tight, modern grotesque (Sohne-style sans, weights `300-500`) paired with monospace for API/code snippets. Mix pill primary CTAs with clean `6px-12px` rounded product cards.
- **Interactive Product Theater:** Replace static marketing screenshots with live, interactive UI previews (checkout flows, code toggles, animated diagrams) that prove how the product works at 60fps.
- **Avoid:** Generic stock illustrations, low-contrast text over busy gradients, or walls of marketing buzzwords without concrete visual proof.

## 10. Micro-interactions - Framer

- **Core Philosophy:** Physics-driven tactile responsiveness that makes interfaces feel alive, direct, and unmistakable without distracting from content.
- **Spring Physics Defaults:** Use velocity-preserving springs (e.g., `stiffness: 200`, `damping: 18`, `mass: 1`) so interrupted hover, drag, or press gestures redirect smoothly instead of snapping back.
- **GPU-Only 60fps Budget:** Animate strictly `transform` (`translate`, `scale`, `rotate`) and `opacity`. Never animate layout-thrashing properties like `width`, `height`, `top`, or `left` directly.
- **Shared-Element Layout Morphs:** Use `layoutId`-style bounding-box transitions to morph cards into detail views, active tab pills across nav items, and expanding accordions seamlessly.
- **Snappy Hover & Tactile Press Patterns:**
  - Color/contrast shifts on primary CTAs to signal interactivity.
  - Subtle image scaling (`scale: 1.03-1.05`) inside `overflow: hidden` frames for clickable media.
  - Tactile press feedback (`scale: 0.97-0.98` on active/tap).
  - Text/content hover reveals kept under `200ms` with identical container dimensions for visible and revealed states to prevent layout shift.
- **Accessible Guardrails:** Always respect `prefers-reduced-motion` by swapping spatial translations/scales for fast opacity fades.
- **Avoid:** Slow (>300ms) routine hover transitions, layout jitter on hover, or animating every element on screen simultaneously.
