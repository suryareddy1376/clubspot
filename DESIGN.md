# ClubSpot Design System

Single source of truth for ClubSpot visual rules across the public landing page, auth pages, and authenticated portal.

## 1. Colour Palette

### Light Theme (default white & orange)
- Canvas: `#FFFFFF` (`--bg-canvas`)
- Section / Soft surface: `#FFF7ED` (`--bg-surface`)
- Elevated card / menu surface: `#FFFFFF` (`--bg-elevated`)
- Headings: `#111827` (`--text-primary`)
- Body copy: `#4B5563` (`--text-secondary`)
- Muted captions: `#6B7280` (`--text-muted`)
- Hairline border: `#F1E3D7` (`--border-subtle`)
- Accent border: `#FED7AA` (`--border-strong`), highlight `#FDBA74` (`--border-highlight`)
- Brand accent: `#EA580C` (`--accent-primary`)
- Primary button fill: `#C2410C` with `#FFFFFF` text (`--accent-cta`, 5.19:1 contrast)
- Hover button fill: `#9A3412` (`--accent-primary-hover`)

### Dark Theme (obsidian & orange)
- Canvas: `#090A0D` (`--bg-canvas`)
- Section surface: `#111318` (`--bg-surface`)
- Elevated card / menu surface: `#151821` (`--bg-elevated`)
- Headings: `#F5F6F8` (`--text-primary`)
- Body copy: `#B6BDC9` (`--text-secondary`)
- Muted captions: `#8B93A5` (`--text-muted`)
- Hairline border: `rgba(255, 255, 255, 0.10)` (`--border-subtle`)
- Accent border: `rgba(251, 146, 60, 0.34)` (`--border-strong`)
- Brand accent text: `#FB923C` (`--accent-text`)
- Primary button fill: `#C2410C` with `#FFFFFF` text (`--accent-cta`)

### Distinct Semantic Colours (separate from ClubSpot orange)
- Success: Emerald (`#047857` text / `#ECFDF5` bg light; `#6EE7B7` text dark)
- Warning: Yellow (`#854D0E` text / `#FEFCE8` bg light; `#FDE047` text dark)
- Danger / Error: Red (`#B91C1C` text / `#FEF2F2` bg light; `#FCA5A5` text dark)
- Info: Blue (`#1D4ED8` text / `#EFF6FF` bg light; `#93C5FD` text dark)

## 2. Typography

- Headings (`h1` to `h6`): **Space Grotesk** (variable Latin `.woff2`, 22.3 KB)
- Body & UI copy: **Inter** (variable Latin `.woff2`, 48.3 KB)
- Code, `reg_no`, and tabular numerals: **System monospace** (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`, 0 KB extra download)
- Total font payload per page: **70.6 KB** (full Latin preserved for real member names)

### Type Scale (`globals.css`)
- `heading-1`: 28px mobile / 48px sm / 52px lg (Space Grotesk, 600)
- `heading-3`: 22px mobile / 28px sm / 32px lg (page titles)
- `heading-5`: 17px mobile / 20px sm / 24px lg (auth/section titles)
- `heading-6`: 16px mobile / 18px sm / 20px lg (modal & panel titles)
- `body-4` / `body-5` / `body-6`: 14px (UI text, table cells, form labels)
- `caption-3` / `caption-4` / `caption-5`: 12px (metadata, badges, hints)

## 3. Spacing & Radius Scale

- Base spacing steps: `4px` (`gap-1`), `8px` (`gap-2`), `12px` (`gap-3`), `16px` (`p-4`), `24px` (`p-6`), `32px` (`space-y-8`), `48px` (`py-12`), `64px` (`py-16`)
- Cards, modals, sheets, and menus: `16px` radius (`rounded-2xl`)
- Buttons and form controls: `12px` radius (`rounded-xl`) on portal pages; pills (`rounded-full`) on landing CTAs & segmented tabs
- Minimum touch target: **`44px x 44px`** on mobile (`min-h-[44px]`)

## 4. Depth & 3D Rules

- **Landing (`/`) & Login (`/login` desktop):** One WebGPU holographic member pass (with CSS fallback and `prefers-reduced-motion` support).
- **Profile (`/profile`):** Small static CSS-only member pass (`StaticMemberPass`). No WebGPU, no tilt, no floating chips.
- **Work pages:** Flat and calm. Hairline borders and soft tinted shadows (`--shadow-card`, `--shadow-soft`). Zero WebGPU, tilt, or floating chips on tables and forms.
- **Raised bottom ledge:** Primary CTA buttons only (`--shadow-cta`). Secondary buttons and menus use soft shadows.
- **Mobile menus, drawers & modals:** Solid opaque `--bg-elevated` surface, dimmed `--backdrop-scrim` overlay (no bleed-through blur), page scroll lock, close on link tap / outside tap / `Escape`.

## 5. Responsive Rules

- Zero horizontal scroll at `360px` and `390px`.
- Data tables render as stacked cards below `md` (`DataTable` or equivalent).
- Prefer hairline dividers and whitespace over nested cards and redundant badges.
- No em dashes anywhere in user-facing copy.

## 6. Shared Components (`src/components/ui/`)

- `Button`, `Card`, `Badge`, `FormControls` (`FieldWrapper`, `Input`, `Select`, `Textarea`)
- `DataTable`, `Tabs`, `Modal`, `BottomSheet`, `ConfirmDialog`, `OverflowMenu`
- `Toast` (`ToastProvider`, `useToast`), `InlineAlert`, `EmptyState`, `Skeleton`, `TabSkeleton`, `CompactStatStrip`, `ProgressBar`, `RollingNumber`
