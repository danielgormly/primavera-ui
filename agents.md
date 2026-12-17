# Primavera UI — Agent Guide

## Overview

Spec-first, framework-agnostic web component library. Zero runtime dependencies. Vanilla Custom Elements (no Shadow DOM). Monorepo managed with **Bun workspaces**, built with **Vite** and **TypeScript**.

**Author:** Daniel Gormly | **License:** MIT

## Repo Structure

Each component is a separately published npm package.

```
primavera-ui/
├── packages/
│   ├── cal/                 # @primavera-ui/cal — week calendar (class API, not a custom element)
│   ├── dnd/                 # @primavera-ui/dnd — drag-and-drop list (+ ./solid entry)
│   ├── minical/             # @primavera-ui/minical — mini calendar, a month grid (class API, not a custom element)
│   └── otp/                 # @primavera-ui/otp — OTP input
│       (each has src/, dev/ playground, vite.config.ts, tsconfig.json, package.json, README.md, LICENSE)
├── docs/                    # Astro documentation site (GitHub Pages), depends on all packages via workspace:*
│   ├── src/pages/           # index, cal, dnd, otp
│   └── astro.config.mjs     # base: /primavera-ui
├── .github/workflows/deploy.yml  # CI: build packages → build docs → deploy
├── package.json             # Workspace root
└── readme.md
```

## Commands

```bash
bun install
bun run build                 # build every package (root)
bun run dev:cal               # Vite playground for a package (also dev:dnd, dev:minical, dev:otp)
cd packages/<pkg> && bun run build   # build one package: JS + .d.ts into dist/
cd packages/cal && bun test   # cal time tests
cd packages/minical && bun test   # minical date tests
cd docs && bun run dev        # Astro dev server
```

Publishing: `cd packages/<pkg> && npm publish --access public` (`prepublishOnly` runs the build). Versions are per package.

## Build & Exports

Vite library mode, ESM only:

| Package / export | Entry file | Provides |
|---|---|---|
| `@primavera-ui/cal` | `packages/cal/src/index.ts` | `PrimaveraCal`, `EventDB`, intent/event types |
| `@primavera-ui/minical` | `packages/minical/src/index.ts` | `PrimaveraMiniCal`, event names/types, `MiniCalLabels` |
| `@primavera-ui/dnd` | `packages/dnd/src/index.ts` | `register()` → `<primavera-dnd>`, `DndSource` |
| `@primavera-ui/dnd/solid` | `packages/dnd/src/solid/index.ts` | `<Dnd>` Solid 2.x component |
| `@primavera-ui/otp` | `packages/otp/src/index.ts` | `register()` → `<primavera-otp>`, `<primavera-otp-input>` |

Custom-element packages expose a `register()` function that defines the elements; nothing registers on import (`sideEffects: false`).

## Component Architecture Patterns

- **No Shadow DOM** — Light DOM for SSR compatibility and easy consumer styling
- **Spec-first** — Each component has a `spec.md` in its directory; code is written to match the spec
- **State separation** — State logic lives in dedicated classes (e.g., `OTPState`, `DndSource`), not in the element
- **Custom events** for inter-component communication
- **ARIA attributes** and keyboard navigation throughout
- **`connectedCallback`** for init; `observedAttributes` + `attributeChangedCallback` for reactive props

## OTP Component (`packages/otp/src/`)

A one-time-password input with configurable length and validation.

| File | Role |
|---|---|
| `index.ts` | Exports & `register()` |
| `otp-container.ts` | `<primavera-otp>` — orchestration, events, DOM |
| `otp-input.ts` | `<primavera-otp-input>` — thin input wrapper |
| `otp-state.ts` | Value storage, validation, insert/delete/paste |
| `otp-keyboard.ts` | Keyboard event mapping |
| `spec.md` | Component specification |

## DnD Component (`packages/dnd/src/`)

Virtualized drag-and-drop list with multi-selection. Modular subsystem architecture.

| File | Subsystem | Role |
|---|---|---|
| `index.ts` | — | Exports & `register()` |
| `dnd-types.ts` | Types | Shared TypeScript interfaces |
| `dnd-container.ts` | Container | `<primavera-dnd>` — main orchestrator (largest file ~29KB) |
| `dnd-source.ts` | Data | Data source with **two-phase commit** (optimistic UI) |
| `dnd-selection.ts` | Selection | Multi-block selection model with merge logic |
| `dnd-virtualization.ts` | Virtualization | Virtual scrolling (visible range, positions, overscan) |
| `dnd-canvas.ts` | Canvas | Canvas-based placeholder/drop-indicator rendering |
| `dnd-autoscroll.ts` | Autoscroll | Auto-scroll during drag with acceleration |
| `dnd-drag-overlay.ts` | Overlay drag | Cursor-following stacked preview |
| `dnd-drag-native.ts` | Native drag | HTML5 DataTransfer drag/drop |
| `dnd-touch.ts` | Touch | 150ms hold threshold, 3px drag buffer |
| `dnd-keyboard.ts` | Keyboard | Platform-aware key bindings |
| `spec.md` | — | Component specification |

**Key DnD props:** `drag-type` (native/overlay), `overscan`, `item-height`, `rounded-select`, `nudge`, `confine-autoscroll`, `autoscroll-buffer`, `drag-stack-count`, `autofocus`

## TypeScript

- **Target:** ES2022, **Module:** ESNext, **Resolution:** bundler
- **Strict mode** enabled
- Declarations emitted to `dist/`
- Libs: ES2022, DOM, DOM.Iterable

## Deployment

GitHub Actions → GitHub Pages at `https://danielgormly.github.io/primavera-ui`
Trigger: push to `main` or manual dispatch.
