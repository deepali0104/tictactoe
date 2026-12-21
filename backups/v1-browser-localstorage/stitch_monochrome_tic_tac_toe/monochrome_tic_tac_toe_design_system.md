---
name: "Monochrome Tic Tac Toe"
description: "A minimalist, high-contrast black-and-white design system for a modern SaaS-grade Tic Tac Toe web application."
---

## Overview

Monochrome Tic Tac Toe pairs architectural Swiss-grid precision with tactile game-board clarity. Built exclusively from pure white, deep obsidian black, charcoal, and neutral greys, the interface eliminates visual noise so every move, score, and winning line commands immediate focus.

The aesthetic is **Minimalist & High-Contrast**: generous negative space, crisp 1px hairline borders, deliberate typographic hierarchy in **Inter**, and tabular monospace numerals in **Red Hat Mono**. Designed for players who appreciate refined digital craft—whether in a quick local 2-player match or a focused duel against the AI.

## Colors

Strictly monochrome. No chromatic accents, no colorful gradients, and no decorative tints. Hierarchy is established solely through surface contrast and crisp border definition.

- **Primary (`#111111`):** Deep obsidian black for primary actions, active player indicators, and dark checkerboard cells.
- **Charcoal (`#292929`):** Elevated dark surface for hover states on dark elements and secondary dark containers.
- **Surface (`#FFFFFF`):** Pure white primary canvas and light checkerboard cells.
- **Surface Container (`#F3F3F3`):** Subtle light grey for secondary panels, scoreboard backgrounds, and hover states on light surfaces.

```yaml
colors:
  primary: "#111111"
  on-primary: "#FFFFFF"
  primary-container: "#292929"
  on-primary-container: "#FFFFFF"
  secondary: "#292929"
  on-secondary: "#FFFFFF"
  secondary-container: "#F3F3F3"
  on-secondary-container: "#111111"
  background: "#FFFFFF"
  on-background: "#111111"
  surface: "#FFFFFF"
  on-surface: "#111111"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#FAFAFA"
  surface-container: "#F3F3F3"
  surface-container-high: "#E5E5E5"
  surface-container-highest: "#D4D4D4"
  on-surface-variant: "#525252"
  outline: "#737373"
  outline-variant: "#E5E5E5"
  charcoal: "#292929"
  on-charcoal: "#FFFFFF"
  light-grey: "#F3F3F3"
  on-light-grey: "#111111"
  inverse-surface: "#111111"
  inverse-on-surface: "#FFFFFF"
```

## Typography

**Inter** drives all headings, navigation, and UI labels with tight display tracking and clean geometric proportions. **Red Hat Mono** is reserved for tabular score counters, move coordinates, and game history timestamps.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 54px
    letterSpacing: -1.2px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.8px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.6px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.4px
  title-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.6px
  mono-lg:
    fontFamily: "Red Hat Mono"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.5px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop views use a centered **Fixed-Max-Width Grid** (`max-w-5xl`, 1024px) with generous outer whitespace so the 3×3 board or mode selection cards sit as the unmistakable focal point. Mobile views collapse to a single-column **Fluid Grid** with 16px outer margins. All spacing follows a strict 4px/8px base rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Surface hierarchy relies on **Low-Contrast Outlines** (`1px solid #E5E5E5`) and subtle tonal shifts between `#FFFFFF` and `#F3F3F3` rather than heavy drop shadows. Active or winning states use high-contrast `#111111` fills or crisp `2px` `#111111` borders.

## Shapes

Clean, architectural geometry with subtle corner rounding. Interactive board cells and primary cards use `16px` (`rounded-lg`) corners; buttons and pills use `10px` (`rounded`) or `9999px` (`rounded-full`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and mechanical. Hover states and symbol placements respond within `120ms` using `transform` and `opacity` only. Winning-line strikes animate smoothly across the 3×3 grid over `350ms` with a decelerating curve. Honours `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  win-line:
    duration: 350ms
    delay: 60ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone:** Confident, concise, and editorial. Short, punchy statements ("A Classic Game. A Timeless Challenge.") with zero filler or exclamation-mark overload outside of match results.
- **Capitalisation:** Title Case for headings and primary action buttons (`Play Again`, `New Game`, `Reset Scores`). Sentence case for subtitles and helper copy.
- **Terminology:** Always use `Player X`, `Player O`, and `Draws`. Use `Play with Friend` and `Play with Computer` for the two game modes.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
