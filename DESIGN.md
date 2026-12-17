# Mind — UI Design System & Anti-Slop Craft Rules

Every UI change in Mind must follow these concrete constraints so the interface remains crisp, legible, and free of generic "AI-slop" patterns.

## 1. Tonal Dark-First Surface Elevation (Never Pitch Black `#000`)

Depth is communicated through controlled surface luminance and 1px hairlines rather than glowing shadows or translucent neon boxes:

| Token | Value | Usage |
| --- | --- | --- |
| `--bg-void` | `#0b0c0f` | Infinite canvas backdrop + subtle `rgba(255,255,255,0.085)` dot grid |
| `--surface-frame` | `#101216` | Section frames (subtle colored dot in header, neutral border) |
| `--surface-card` | `#16181e` | Cards, artifacts, sticky base |
| `--surface-panel` | `rgba(20, 22, 27, 0.96)` | Floating HUD bars, tool rail, drawers, popovers |
| `--surface-elevated` | `#1c1f27` | Hover fills, secondary buttons, active tabs |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Default structural hairline |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | Interactive hover/selected hairline |

## 2. Typography & Text Contrast

- **Display / Headings:** `Plus Jakarta Sans` (`-0.02em` to `-0.03em` tracking)
- **UI Body:** `Inter` (`font-feature-settings: 'cv02', 'cv03', 'cv04', 'cv11'`)
- **Code / Coordinates / Shortcuts:** `JetBrains Mono` with `font-variant-numeric: tabular-nums`
- **Primary Text:** `#ededf0` (avoids optical halation from pure `#ffffff` on dark surfaces)
- **Secondary Text:** `#a1a1aa` · **Muted Text:** `#71717a`
- **Minimum Size Floor:** Never use unreadable micro-text below `11px` for interactive UI labels.

## 3. Strict Radius & Spacing Discipline

- `--radius-sm: 6px` — controls, toolbar buttons, inputs, status chips, `kbd`
- `--radius-md: 10px` — cards, sticky notes, tool rail, menus
- `--radius-lg: 14px` — section frames, modals, Review Studio
- `--radius-pill: 999px` — strictly reserved for circular dots and true pill toggles

## 4. Functional Color Only (Banned Patterns)

- **No decorative ambient neon halos** behind the canvas or 3D viewport (no radial purple/cyan spotlight glows).
- **No permanent chrome clutter:**
  - Frame resize handles appear **only when selected**.
  - Minimap starts collapsed behind the compact `Map` toggle.
  - Bottom tool helper text appears **only when a creation tool (`activeTool !== 'select'`) is active**.
  - Connection status is displayed in **one** single top-right control, never duplicated in the footer.
  - Utility toggles (Audio) never share the solid-white active style reserved for the selected canvas tool.
- **No pill-on-pill badge stacking** on cards: use a clean `6px` semantic dot + inline text (`Waiting`, `Approved`).
- **Flat by default in Review Studio:** Mockups open flat and razor-sharp (`tilt3D = false`) over a dimmed backdrop scrim with custom dark thin scrollbars injected into sandboxed iframes.
