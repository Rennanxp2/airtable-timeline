# Airtable Timeline Prototype

An interactive timeline component built with React that supports zooming, drag & resize, inline editing, multi‑selection, group movement, multi‑day creation, marquee selection, keyboard accessibility, adaptive label density, undo/redo history, tooltips, and optional automatic lane reflow.

## 1. What I Like About This Implementation
* Rich interaction surface (drag, resize, multi‑create, marquee selection, group drag) without relying on a heavy timeline library.
* Central reducer + bounded history (100 snapshots) gives deterministic undo/redo and keeps mutation logic pure/testable.
* Explicit `laneIndex` on each item enables vertical movement & group lane shifting while still allowing an auto reflow mode.
* Adaptive tick label density—no toggle needed; fewer controls, cleaner UI.
* Accessibility: ARIA roles, focus restoration after inline edit, keyboard parity for all core operations, live region for edit state.
* Virtualized ruler (only ticks near viewport) + simple layout math keeps rendering lean.
* Group drag metadata (original positions) prevents cumulative rounding drift.
* Tooltip with clamp + flip improves usability at narrow widths and communicates range & duration during creation.

## 2. What I Would Change If Rebuilding
| Area | Improvement |
|------|-------------|
| Component size | Split `Timeline` into Ruler, ItemsLayer, InteractionLayer, Overlays. |
| Performance | Horizontal + vertical item virtualization for thousands of items. |
| Scale abstraction | Introduce a generic time scale utility (enable week/month views). |
| Packing strategy | Incremental conflict resolver instead of full re-pack or manual lane drifting. |
| Animations | Smooth zoom interpolation & drag ghost transitions. |
| Theming | Central token file / CSS variables for dark & custom themes. |
| Tests | Add unit + interaction tests (see section 4). |
| Touch support | Pointer events + pinch zoom. |
| Internationalization | Pluggable date formatting + locale tick rules. |

## 3. Design Decision Rationale
**No timeline framework**: Demonstrates raw reasoning about layout & interactions.

**Reducer architecture**: All state transitions are explicit, aiding debugging and enabling history snapshots.

**Lane indices stored on items**: Simplifies cross‑lane drag and group moves; reflow is opt‑in rather than always-on.

**Zoom model (`zoomDaysPer100Px`)**: Inverted from px/day; easy to clamp and map to a multiplier display.

**Adaptive labels**: Empirical thresholds vs. over‑engineering a scale algorithm—fast to tune.

**Group drag original snapshot**: Ensures consistent delta application independent of drag path jitter.

**Removed “show all labels” toggle**: Reduced UI noise after adaptive logic worked well alone.

**Inspiration**: Observed Airtable & Notion timelines (behavioral reference only) focusing on: inline rename, smooth drag handles, and selection patterns; implemented a minimal subset—no copied code or styling.

## 4. How I Would Test With More Time
### Unit Tests
* Reducer: add/edit/delete, resize bounds, group lane shift, multi‑selection edge cases, undo/redo integrity.
* Utilities: date math (`dayOffset`, `computePxPerDay`), adaptive step thresholds.

### Interaction / E2E (Playwright or Cypress)
* Drag move & commit: assert new dates + history snapshot.
* Shift+Drag creation: verifies correct start/end & prevents overlap.
* Marquee vs single clicks: selection set correctness.
* Keyboard resize (Alt+Shift+Arrows) boundaries.
* Undo after grouped drag restores originals.

### Accessibility
* Axe run: roles, labels, contrast.
* Keyboard-only flows: create, edit, move, delete.

### Performance
* Synthetic 5k item dataset scroll & zoom profiling (<16ms frame budget target).
* Memory after repeated undo/redo cycles (bounded stack enforced).

### Visual Regression
* Storybook stories: base, dark mode, selection, drag preview, tooltip, creation preview.

## 5. Build & Run Instructions
Project uses Parcel.

### Prerequisites
* Node.js >= 16

### Install
```bash
npm install
```

### Start Dev Server
```bash
npm start
```
This opens the app and renders sample data from `src/timelineItems.js` automatically.

### File Map (Core)
```
src/
  components/Timeline.js        # Main interactive timeline component
  domain/timelineReducer.js     # State machine + history
  assignLanes.js                # Lane packing helper
  utils/date.js                 # Date helpers
  utils/layout.js               # px/day calculations
  timelineItems.js              # Sample data
  index.js                      # App bootstrap + usage panel
  app.css                       # Styles
```

## 6. Implemented Features
* Zoom (slider, Ctrl+Wheel, +/- keys) with relative multiplier
* Drag move, start/end resize handles
* Cross‑lane movement & lane highlight for group drags
* Multi‑selection (click, Ctrl/Cmd+click, Shift+Arrow extend, marquee Alt+Drag)
* Group drag & grouped lane reassignment
* Multi‑day creation (Shift+Drag) + single-day quick add (click / Enter preview)
* Inline rename (double‑click; Enter commit; Esc cancel)
* Undo / redo (Ctrl+Z / Ctrl+Shift+Z) with cap (100)
* Adaptive day tick density (virtualized)
* Tooltip with clamp & vertical flip; duration preview during creation
* Prevent overlapping creation in same lane
* Accessible focus & live region announcements

## 7. Potential Next Steps
* Local persistence (last zoom, selection)
* Week / month aggregation toggle
* Snap-to-week or snap-to-month modifiers
* Export to PNG / SVG
* Advanced filtering & search highlighting
* Read-only mode prop
* Optional overlapping items with stacked visual density indicator

## 8. Known Limitations
* No item virtualization for very large datasets yet
* Heuristic tick spacing may need tuning at extreme zoom levels
* No touch / mobile gestures implemented
* No localization layer for date formats
* Ruler only shows days (months implied via density changes)

## 9. Sample Data Format
Items are objects:
```js
{ id: Number, start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', name: String, laneIndex?: Number }
```
`end` is inclusive, so width uses `(end - start + 1)` days.

## 10. Troubleshooting
| Issue | Tip |
|-------|-----|
| Items overlap unexpectedly | Validate chronological integrity of input & lane indices; consider enabling auto reflow. |
| Drag feels misaligned | Check `computePxPerDay` and current `zoomDaysPer100Px` value. |
| Resize jumps | Ensure minimum 1-day inclusive logic in reducer. |
| Zoom extremes too coarse | Adjust clamp range in reducer & slider min/max. |
| Tooltip off-screen | Confirm container width & scroll calculations. |

## 11. Glossary
| Term | Meaning |
|------|---------|
| Lane | Horizontal row for non-overlapping bars. |
| Tick | Vertical rule + optional date label on ruler. |
| Inclusive End | End date counts fully toward width. |
| Marquee | Drag rectangle selecting multiple items. |

## 12. License / Usage
Internal assignment / evaluation prototype. No open-source license declared.

---
If you need this README translated or trimmed for brevity, let me know.
