---
name: FitBite
description: The day drawn as a kolam; every small good act closes one loop.
colors:
  oxide-floor: "#7a2a1c"
  oxide-deep: "#5e1f14"
  oxide-ink: "#6e2416"
  rice-flour: "#fbf7f1"
  turmeric: "#e9a81e"
  turmeric-hover: "#d99a12"
  turmeric-text: "#8a5c00"
  turmeric-wash: "#fcf0d2"
  turmeric-ink: "#2a1410"
  neel: "#2f4b9a"
  neel-wash: "#e4e9f7"
  leaf: "#276b43"
  leaf-fill: "#3f9461"
  leaf-wash: "#e2f1e7"
  sindoor-warn: "#a5481b"
  sindoor-wash: "#fbeadf"
  kumkum: "#b3233f"
  kumkum-wash: "#fbe4e8"
  limewash: "#f4f5fa"
  panel: "#ffffff"
  panel-tint: "#eaedf6"
  ink: "#1c2030"
  ink-muted: "#5a6079"
  line: "#dde1ee"
  line-strong: "#c3c8dc"
typography:
  display:
    fontFamily: "Baloo 2, Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Baloo 2, Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "1.4rem"
    fontWeight: 650
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Baloo 2, Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 650
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Baloo 2, Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.01em"
    fontFeature: "\"lnum\" 1, \"tnum\" 1"
  body:
    fontFamily: "Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 650
    letterSpacing: "0.07em"
  note:
    fontFamily: "Mukta, Segoe UI, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "10px"
  md: "14px"
  pill: "999px"
spacing:
  dot: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.turmeric}"
    textColor: "{colors.turmeric-ink}"
    rounded: "{rounded.sm}"
    padding: "9px 18px"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.turmeric-hover}"
    textColor: "{colors.turmeric-ink}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "9px 18px"
    height: "42px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.neel}"
    rounded: "{rounded.sm}"
    padding: "9px 18px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.kumkum}"
    rounded: "{rounded.sm}"
    padding: "9px 18px"
  chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "6px 13px"
    height: "34px"
  chip-pressed:
    backgroundColor: "{colors.neel}"
    textColor: "{colors.panel}"
    rounded: "{rounded.pill}"
  nav-tab-active:
    backgroundColor: "{colors.turmeric}"
    textColor: "{colors.turmeric-ink}"
    rounded: "{rounded.pill}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "24px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
    height: "44px"
  tag:
    backgroundColor: "{colors.panel-tint}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.pill}"
    padding: "2px 9px"
---

# Design System: FitBite

## Overview

**Creative North Star: "The Kolam at the Doorstep"**

FitBite draws the day the way a rice-flour kolam is drawn at the threshold each morning: dots first, then loops around them. Every small good act (a glass of water, a logged meal, a swapped craving, a check-in, moving, sleep) closes one loop. The shell is the red-oxide floor of the doorstep with a faint rice-flour dot grid; the pages beyond it are cool limewash panels where the working happens.

The system is built for Operate mode: short moments on a phone, one tap to act. Density is moderate, numbers lead, and state is always shown by line form as well as colour: a solid line is done, a part-drawn line is in progress, a dotted line has not started. It deliberately refuses the category default of mint-green rings on a white dashboard.

Warmth comes from material, not decoration: oxide, turmeric, neel indigo, leaf green and kumkum red are the pigments of an Indian threshold, each with one job. Type is a rounded Indian-foundry display face for headings and figures over a plain, legible text face. No emojis appear anywhere.

**Key Characteristics:**
- Red-oxide shell (header, phone tab bar, Today's threshold band, agent panel head) with a 16px rice-flour dot grid; no dot grid anywhere else.
- Limewash ground with white panels, fine borders and softly rounded corners.
- Turmeric for actions with dark oxide ink on it; neel for data, water and selection; leaf for done; kumkum and sindoor for debt and warnings.
- Meters drawn as kolam loops around pulli dots, not progress rings.
- Met vs not-met carried by form (solid vs outlined or dashed), never colour alone.
- Every calorie figure is followed by the note "Calories are approximate estimates, not exact values."

## Colors

A threshold palette: earth-red floor, turmeric for the hand that acts, indigo for measurement, leaf for completion, set on cool limewash.

### Primary
- **Red-Oxide Floor** (oxide-floor): The shell: sticky header, phone tab bar, Today's full-bleed threshold band, agent button and panel head, app icon tile. Always carries the rice-flour dot grid. Hover and pressed shell states step to **Oxide Deep** (oxide-deep).
- **Oxide Ink** (oxide-ink): Heading colour on limewash panels (h1 to h3, figure centres in rings, fold titles, companion names).
- **Rice Flour** (rice-flour): Text, lines and loops drawn on the oxide floor; never used as a page background.

### Secondary
- **Turmeric** (turmeric): The action colour. Primary buttons, the active header tab, focus outlines, chart goal lines, the done petals of the kolam and the brand mark's pulli dots. Hover is **Turmeric Hover** (turmeric-hover). As text it becomes **Turmeric Text** (turmeric-text) for links, money and "Log a meal" style footers; as a soft field it is **Turmeric Wash** (turmeric-wash), used for chip hover and text selection.
- **Turmeric Ink** (turmeric-ink): The only text colour allowed on a turmeric fill.

### Tertiary
- **Neel Indigo** (neel): Data, water and selection. Kolam loop lines on limewash, water meters, chart bars and lines, pressed chips, the active segmented option, input focus borders, the coach's seal. **Neel Wash** (neel-wash) is its soft field: coach boxes, the "lighter" swap option, the active sub-nav pill, under-goal chart bars.
- **Leaf** (leaf / leaf-fill / leaf-wash): Done. Leaf is text ("Done", healthy swap kind), Leaf Fill is a met bar or a completed chip, Leaf Wash is the healthy swap option and "great" meal notes.
- **Sindoor** (sindoor-warn / sindoor-wash): Over-goal and heavy: over-budget bars, negative treat credit, heavy meal notes, error status.
- **Kumkum** (kumkum / kumkum-wash): Destructive actions and debt.

### Neutral
- **Limewash** (limewash): Page ground, with a faint neel tint.
- **Panel** (panel): Cards, inputs, chips, sheets.
- **Panel Tint** (panel-tint): Footer, segmented track, soft cards, bot messages, quiet tags.
- **Ink** (ink) and **Ink Muted** (ink-muted): Body text and secondary text; muted also draws not-started dotted guides.
- **Line** (line) and **Line Strong** (line-strong): Card borders and list rules; strong lines frame inputs and secondary buttons and draw the dotted kolam guides.

The dark theme ("the same doorstep at night, under one lamp") re-tunes every role on a deep indigo ground; its values are recorded per token in the sidecar.

### Named Rules
**The One Pigment, One Job Rule.** Turmeric acts, neel measures, leaf completes, sindoor and kumkum warn. A colour never borrows another's job: no turmeric data bars, no neel buttons as primary actions.

**The Dark Ink On Turmeric Rule.** Turmeric fills always carry Turmeric Ink text, never white. White on turmeric fails contrast and reads as a different brand.

**The Floor Is The Shell Rule.** The oxide floor and its dot grid belong to the shell and Today's threshold band only. Content panels stay limewash.

## Typography

**Display Font:** Baloo 2 (self-hosted, 400 to 800 variable; falls back to Mukta, Segoe UI, system-ui)
**Body Font:** Mukta (self-hosted at 400, 500, 600, 700; falls back to Segoe UI, system-ui)

**Character:** A rounded Indian Type Foundry display face gives headings and figures the soft, chalk-drawn warmth of the kolam; Mukta keeps the working text plain and fast to read. Both ship as local woff2 files so the app works offline.

### Hierarchy
- **Display** (700, 2.5rem, 1.05): Page titles. Today's greeting runs larger (2.75rem desktop, 2rem phone); all h1 drop to 1.9rem under 600px.
- **Headline** (650, 1.4rem, 1.15): Card and section titles.
- **Title** (650, 1.15rem, 1.15): Sub-section titles, meal headings, swap names.
- **Figure** (700, 2.25rem, 1.05, tabular lining figures): Running totals (kcal, ml, rupees, steps). Today's figures run at 3rem. Figures sit right-aligned in tabular figures wherever they form a column.
- **Body** (400, 1rem, 1.55): All running text; page intros cap at 640px.
- **Label** (650, 0.75rem, 0.07em, uppercase): Only the small stat label directly above a figure ("Calories left", "Water") and status tags. Never above a heading.
- **Note** (400, 0.8rem, 1.45, italic, muted): The calorie estimate note and source lines.

### Named Rules
**The Rank By Weight Rule.** The scale is short; rank comes from weight, face and case as much as size. Headings are Baloo 2 in oxide ink, labels are small Mukta uppercase in muted ink.

**The Honest Figure Rule.** Every calorie figure is followed by the note "Calories are approximate estimates, not exact values." in the note style.

## Layout

A single centred column, max 1080px wide (Today narrows to 960px), padded 40px top and 20px sides on desktop, 24px and 16px on phones. Spacing grows from a 4px dot pitch: 8 and 12px inside controls, 16px between stacked blocks, 20px grid gaps, 24px card padding, 28 to 32px between page head and content. (The direction contract asked for strict 8px steps; the build settled on 20px gaps and 28px heads, and the build is recorded.)

Grids use auto-fit columns (minimums 300px for pairs, 220px for threes, 200px for fours). Today shows a three-card working row that collapses to one column under 860px, under a full-bleed oxide threshold band holding the greeting and the kolam. At 720px and below the header tabs move into a fixed four-slot oxide tab bar at the bottom, and Ask FitBite docks into it as a fifth round slot. Sub-pages sit in a quiet white pill strip under the header.

## Elevation & Depth

Mostly flat with one soft ambient lift. Cards rest on a faint two-layer shadow; hoverable link cards rise 2px with a deeper lift shadow and a turmeric border. Inside a card, depth never stacks: grouped content is separated by top rules and spacing, not by nested panels.

### Shadow Vocabulary
- **Rest** (`0 1px 2px rgba(28,32,48,.06), 0 10px 24px -14px rgba(28,32,48,.18)`): Cards, folds, swap options.
- **Lift** (`0 2px 4px rgba(0,0,0,.08), 0 18px 34px -14px rgba(0,0,0,.3)`): Hovered link cards, toasts, the agent button.
- **Overlay** (`0 20px 60px rgba(0,0,0,.35)`): Modals and the add-food sheet, over a 55% indigo scrim.

### Named Rules
**The No Box In A Box Rule.** A card never contains another bordered or filled box. Inner groups (coach output, folded cards, streaks, badges, the two saved swap options) are split by a 1px top rule in Line and spacing.

## Shapes

Corners are softly rounded like chalk lines: 14px for cards, panels, sheets and the agent panel; 10px for buttons, inputs and the segmented track; full pills for header tabs, sub-nav, chips and tags. Avatars are circles in the header and 16px squircles on the profile picker. The recurring silhouette is the kolam loop: a closed petal curve around a centre pulli dot, stroked with round caps and joins. Dotted strokes (round-capped, zero-length dashes) mean "not started"; dashed borders mean "not met" or "locked"; solid strokes and fills mean done.

## Components

### Buttons
Tactile and plain: a solid pigment block, nothing more.
- **Shape:** gently rounded (10px), 42px tall; small is 34px, big is 50px.
- **Primary:** turmeric fill with turmeric ink, 650 weight.
- **Hover / Focus:** fill darkens to turmeric hover; press nudges down 1px; keyboard focus is a 2px turmeric outline offset 2px on every control.
- **Secondary:** white with a strong line border; hover tints the panel and turns the border neel.
- **Ghost:** transparent neel text. **Danger:** transparent kumkum text with a strong line border, kumkum wash on hover.

### Chips
- **Style:** white pill, strong line border, 0.875rem text.
- **State:** hover takes turmeric wash and turmeric text; a pressed toggle chip fills neel with white text.

### Goal Chips
Six daily goals in pill form, state shown by border form: dashed strong line when not started, solid neel with a neel-wash fill by share when in progress, solid leaf fill with white text when done.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** white panel on limewash; soft cards use panel tint without shadow.
- **Shadow Strategy:** Rest at rest, Lift on hover for link cards (see Elevation).
- **Border:** 1px Line; turmeric on hover for link cards.
- **Internal Padding:** 24px (26px on Today cards, 22px on phones).

### Inputs / Fields
- **Style:** white, 1px strong line border, 10px radius, 44px minimum height, muted placeholder.
- **Focus:** border turns neel with a 3px neel-wash halo (turmeric in dark theme).

### Navigation
Brand (kolam mark plus "FitBite" in Baloo 2) and four pill tabs on the oxide floor; inactive tabs in rice flour at 76%, hover on oxide deep, the active tab filled turmeric with dark ink. The theme toggle and profile chip are outlined in faint rice-flour lines. On phones the bottom oxide tab bar shows line icons with labels; the active tab is rice flour with a turmeric icon.

### Kolam (signature)
Today's six goals drawn as six petal loops around a centre dot in a 220-unit field. A loop's dotted guide is always present; its line draws round by share; a done petal fills turmeric. On the oxide band the lines are rice flour; on limewash they are neel. Beside it a list names each goal with a 12px mark (dotted outline, half-filled, or solid turmeric) and a right-aligned tabular state. Loops draw themselves once on open (1.1s, staggered 90ms), and not at all under reduced motion.

### Loop Meter (signature)
Water and calorie meters use one kolam loop with pulli dots instead of a ring: dotted guide in line strong, a 6-unit neel line drawn by share, leaf when met, sindoor when over, the figure centred in oxide ink.

### Coach
Output from the shared agent skill. Standalone, a neel-wash panel with a small neel seal before its Baloo 2 label; inside a card, it drops its box and sits under a top rule.

### Charts
Bars and lines in neel on Line grids with a dashed turmeric goal line. Under-goal bars are outlined (neel wash with a neel stroke), met bars are solid leaf, over bars solid sindoor; the legend repeats the same forms.

## Do's and Don'ts

### Do:
- **Do** put dark turmeric ink text on every turmeric fill.
- **Do** follow every calorie figure with "Calories are approximate estimates, not exact values." in the muted italic note style.
- **Do** show met vs not-met by form: solid fill or line for met, outlined or dashed for not met, dotted for not started.
- **Do** separate groups inside a card with a 1px top rule and spacing.
- **Do** set running totals in Baloo 2 with tabular lining figures, right-aligned in columns.
- **Do** keep the dot grid on the oxide shell only.
- **Do** keep fonts and icons as local files and inline SVG so the app works offline.
- **Do** run `npm run build-sw` after changing any shipped file, so the service worker cache list and version stay current.

### Don't:
- **Don't** use emojis anywhere in the interface.
- **Don't** put an uppercase kicker or eyebrow above a heading; uppercase is reserved for the small stat label above a figure and for tags.
- **Don't** use one-sided accent bars (a coloured left or top border on a card or callout).
- **Don't** nest a bordered or filled box inside a card.
- **Don't** carry state by colour alone.
- **Don't** put white text on turmeric.
- **Don't** fall back to mint-green progress rings on a white dashboard.
