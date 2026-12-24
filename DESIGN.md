---
name: AI Stats
description: A calibrated, source-backed console for comparing AI model capability, cost, speed, and evidence quality.
colors:
  measurement-black: "#090b0d"
  console-surface: "#101417"
  raised-surface: "#171d20"
  intelligence-base: "#0f1114"
  intelligence-surface: "#151719"
  grid-hairline: "#2c2e31"
  warm-paper: "#f2f1ea"
  supporting-copy: "#c5cbc8"
  muted-reading: "#858d90"
  action-copper: "#d86d4a"
  intelligence-copper: "#c6764d"
  plot-blue: "#668796"
  evidence-green: "#89c8b6"
  caution-gold: "#d0a85a"
typography:
  display:
    fontFamily: "Geist, Nebula Sans, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(2.25rem, 7vw, 4.9rem)"
    fontWeight: 700
    lineHeight: 0.96
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Geist, Nebula Sans, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(1rem, 2vw, 1.35rem)"
    fontWeight: 700
    lineHeight: 1.1
  body:
    fontFamily: "Geist, Nebula Sans, Arial Narrow, Helvetica Neue, sans-serif"
    fontSize: "clamp(15px, 1.2vw, 16px)"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "JetBrains Mono, SFMono-Regular, Roboto Mono, Consolas, monospace"
    fontSize: "0.67rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0.1em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "10px"
  xl: "14px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  2xl: "2rem"
  3xl: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.action-copper}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.7rem 1.35rem"
    height: "44px"
  control:
    backgroundColor: "{colors.console-surface}"
    textColor: "{colors.warm-paper}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.7rem 0.85rem"
    height: "44px"
  card:
    backgroundColor: "{colors.console-surface}"
    textColor: "{colors.warm-paper}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  chip-selected:
    backgroundColor: "{colors.action-copper}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0.5rem 0.75rem"
---

# Design System: AI Stats

## Overview

**Creative North Star: "The Calibrated Console"**

AI Stats should feel like a trusted measurement instrument, not a marketing dashboard. The interface is dense enough to reward investigation but disciplined enough that a first-time visitor can select an evidence lens, understand the ordering method, and inspect the measurements without decoding the page.

Near-black fields, warm neutral type, muted copper controls, restrained blue-gray plots, and monospaced measurement labels create a recognizable technical world. Hairline dividers carry most of the structure. The system avoids oversized ornamental cards, decorative gradients, and universal-rank spectacle.

**Key Characteristics:**

- Evidence-first hierarchy with task and budget lenses immediately available.
- Compact measurement labels paired with plain-language interpretation.
- Hairline grids and tonal layering instead of card sprawl.
- Copper reserved for active selections, source states, and the budget line.
- Charts remain readable as data tables or source receipts.

## Colors

The palette uses warm neutrals over a near-black instrument panel, with copper for action, blue-gray for comparison, and green or gold only for evidence states.

### Primary

- **Action Copper:** Reserved for primary actions, active controls, key links, and the most important point in a chart.

### Secondary

- **Plot Blue:** Carries comparison series without competing with the primary action.
- **Evidence Green:** Marks healthy sources and strong evidence, never generic decoration.
- **Caution Gold:** Marks partial or aging evidence that remains usable with context.

### Neutral

- **Measurement Black:** The default page canvas.
- **Console Surface:** The resting surface for controls and grouped content.
- **Raised Surface:** A sparingly used layer for drawers and strongly separated regions.
- **Warm Paper:** Primary text with a softer character than pure white.
- **Supporting Copy:** Secondary text that still needs comfortable reading contrast.
- **Muted Reading:** Metadata, axes, and supporting descriptions.
- **Grid Hairline:** Dividers, plot frames, and the measurement grid.

### Named Rules

**The One Signal Rule.** Copper should occupy a small fraction of a screen. Its scarcity gives selections and primary actions meaning.

**The Evidence Color Rule.** Green and gold communicate source or score state. They are not alternate brand accents.

**The Lab Colour Rule.** Each lab keeps the hue its chart lines have, wherever it is named: a small square beside the name, or the tint of a single-ink logo. A square is always a lab and a round dot is always a state.

**The Category Colour Rule.** A benchmark that plainly tests math, code, reasoning, knowledge, agents or vision carries a tinted chip with that word. One that mixes subjects carries none.

**The Better and Worse Rule.** A difference is green when the other model does better and red when it does worse, and the words say which, so the colour is never the only signal.

## Typography

**Display Font:** Geist with Nebula Sans and system sans fallbacks
**Body Font:** Geist with Nebula Sans and system sans fallbacks
**Label/Mono Font:** JetBrains Mono with SFMono and common monospace fallbacks

**Character:** The sans family keeps long analytical copy calm and direct. The mono family gives labels, controls, values, and source metadata the precision of an instrument readout.

### Hierarchy

- **Display** (700, responsive, tight): Route titles and the primary product statement. Keep the measure compact enough that the task begins in the first viewport.
- **Headline** (700, responsive, compact): Section titles and analysis panel headings.
- **Body** (400, responsive, relaxed): Explanations, methodology, and model context. Keep long passages near 70 characters per line.
- **Label** (700, compact, tracked): Metrics, filters, axes, statuses, and source metadata. Uppercase only when it improves scanning.

### Named Rules

**The Readout Rule.** Mono type identifies measurable or operational information. It does not replace readable body copy.

## Layout

The core page uses a 1200px content boundary with a 1rem minimum gutter. Compare views may widen to 1320px when the extra width directly supports plots or side-by-side model evidence.

Composition starts with a current benchmark snapshot, continues through a compact evidence lens and source receipt seam, then opens into overview plots and deeper tables. Analytical panels join through shared borders and grid lines instead of becoming unrelated floating cards.

The spacing rhythm is based on quarter-rem steps and grows through half, three-quarter, one, one-and-a-half, two, and three rem intervals. At tablet widths, four-column evidence strips become two columns. On small screens, comparison lenses and evidence grids become a single column, controls reach a 44px minimum target, and wide tables scroll within their own labeled region.

## Elevation & Depth

The system is flat by default. Depth comes from tonal surfaces, border contrast, and a subtle inset glass edge. Shadows are reserved for interactive cards, overlays, and focus moments where the layer relationship would otherwise be unclear.

### Shadow Vocabulary

- **Low:** A small ambient shadow for pressed or compact interactive states.
- **Panel:** A broad, quiet shadow for a hovering analytical card.
- **Overlay:** The strongest ambient shadow, reserved for drawers and transient layers.
- **Action Glow:** A copper-tinted shadow used only on the primary action.

### Named Rules

**The Flat-by-Default Rule.** Data regions are separated by hairlines and tone. A shadow must explain interaction or layering.

## Shapes

Corners are small and functional. Controls and buttons use the smallest radius, normal cards use the medium radius, and larger radii are reserved for overlays. Status dots and plot points may be circular because the geometry encodes state or a coordinate. Borders remain one pixel unless a semantic score badge requires stronger separation.

## Components

### Buttons

- **Shape:** Compact rectangular control with a small radius and a 44px minimum target.
- **Primary:** Copper fill, white label, mono uppercase text, and a restrained ambient glow.
- **Hover / Focus:** A two-pixel lift for pointer hover, a visible copper focus treatment, and no motion when reduced motion is requested.
- **Secondary:** Console surface with a hairline border. Copper appears on hover or focus, not at rest.

### Chips

- **Style:** Small mono controls that read as filters or modes rather than decorative pills.
- **State:** Selected chips use copper fill. Unselected chips stay neutral with a hairline border and full keyboard focus.

### Cards / Containers

- **Corner Style:** Medium radius with a one-pixel border.
- **Structure:** Prefer joined panels, split rows, and shared borders. A standalone card must represent a true movable or interactive unit.
- **State:** Interactive cards may lift slightly. Static analytical regions remain flat.

### Inputs and Selects

- **Shape:** Small radius for boxed controls; borderless lens selects may use a single bottom rule.
- **Color:** Console surface and warm text with muted placeholder or helper copy.
- **Focus:** Copper border or a two-pixel copper-derived outline with sufficient contrast.

### Charts and Evidence Tables

- **Plot:** Each lab has one hue, shared by every model family from that lab. A line joins the reasoning levels of one model, lowest effort first, so the cost of extra reasoning reads as a slope. Within a hue every model line has a shade of its own, read from its name, so GPT-6.2 Sol and GPT-6.1 Terra differ and each keeps its shade on every page. Reasoning switched off is an open mark, off the line. The Pareto line joins, with one light dashed line from first to last, the points no other shown model beats: none scores at least as high for less, or higher for the same cost. It is neutral, named on the plot, and has no marks of its own and never a lab hue. It says nothing about the space between two points, so it has no steps and no shaded side. The hairline grid stays visible but quiet.
- **Emphasis:** One rule covers lines, points, and labels. An inspected family is drawn in full and the rest recede. While the Pareto line is on, its points keep their full color and every other mark steps back to 42%, from the first paint on. Names and numbers never fade with the marks.
- **Labels:** Models are named beside their lines, and labels never overlap: one that has no room steps aside. Narrow plots name the models under the plot. Axis ticks and values use mono text, and money carries its $ sign. Never encode an important distinction by color alone.
- **Reading:** Hover, focus or tap shows the record at the point: score, cost, speed, level and date, with a flag on each axis. The points are one tab stop. Left and Right walk one model by effort, Up and Down go between models by score, and Escape lets go.
- **One model, lit everywhere:** A row that names a model carries `data-family`. Pointing at it lights that model in the chart, and pointing at a chart line lights its rows (`use-family-link.ts`).
- **Automatic selection:** Scatter views open on the Pareto line and the newest model of each leading line (`leading-lines.ts`), with every measured reasoning level of those families. Cost axes open on a log scale.
- **Layers:** Optional layers explain the measurements and never move a point: a draggable budget line that rings the best record under it, lines of equal score per dollar, point size for output speed, a shaded region showing what beats the inspected record, a dotted ring for releases in the last 30 days, and fading for records not observed recently. Each active layer states what it shows in one line above the plot. Copper appears only on the budget line and on a ringed answer.
- **Timeline:** The timeline replays one index version month by month, keeps the axes fixed, and keeps today's Pareto line in view as a faint reference.
- **The visitor's own numbers:** A workload, a custom weighting, or uploaded scores may replace an axis. The axis title then says so, the weights or file name stay visible, and the result is never described as an AI Stats score.
- **Views:** Every chart can also be read as ranked bars or a sortable table of the same records. The two cost charts add a range view, one bar per model family from its cheapest to its dearest measured reasoning level, with a tick for each level. Benchmark bars carry a whisker of one standard error where the publisher records it.
- **Per task by source:** Publishers run different tasks, so their raw numbers never share an axis: each source has a column and a scale of its own. Merged shows a ratio against a typical model with the range between sources, and `TASK_MERGE` in `task-sources.ts` decides which measures may be ranked, shown as rough, or not merged. A model with one source sits apart, hollow and without a rank.
- **Fallback:** Provide a table, receipt, or textual interpretation for the same claim.

### Source Health

- **Structure:** A joined grid of source records with status, refresh time, coverage, and a short operational message.
- **State:** Green means healthy, gold means stale or partial, and copper-red means failed. Every color state also has a text label.

## Do's and Don'ts

### Do

- Do begin with current measured evidence and expose any ordering formula nearby.
- Do pair every synthesized view with source quality, freshness, and missing-data context.
- Do use compact grids, shared rules, and deliberate whitespace to organize dense information.
- Do keep mobile controls reachable and analytical overflow contained.
- Do preserve keyboard focus, reduced-motion behavior, and non-color status labels.

### Don't

- Don't present one universal leaderboard as objective truth.
- Don't fill the page with interchangeable rounded cards.
- Don't use copper, green, or gold as decoration.
- Don't hide methodology behind an unexplained score.
- Don't animate plots or controls when the motion does not clarify a state change.
