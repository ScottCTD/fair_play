---
name: UI Complete Redesign
overview: Complete UI redesign of Fair Play using NativeWind v5 / Tailwind CSS v4, a new visual identity, a reusable component library, and dark mode -- eliminating the massive code duplication across screens and replacing the verbose StyleSheet approach.
todos:
  - id: nativewind-infra
    content: "Phase 1: Install NativeWind v5 + Tailwind v4, create metro.config.js, postcss.config.mjs, global.css with design tokens, tw/ wrappers, update root layout"
    status: completed
  - id: ui-component-library
    content: "Phase 2: Build reusable UI component library (Button, Card, Input, Badge, StatCard, Dialog, Skeleton, EmptyState, SectionHeader, PageLayout, Avatar)"
    status: completed
  - id: layout-navigation
    content: "Phase 3: Rewrite tab layout and responsive helpers with new design"
    status: completed
  - id: screen-auth
    content: "Phase 4a: Redesign AuthScreen with new UI kit"
    status: completed
  - id: screen-sessions
    content: "Phase 4b: Redesign SessionsScreen + extract CreateSessionModal"
    status: completed
  - id: screen-session-detail
    content: "Phase 4c: Redesign SessionDetailScreen + extract MatchCard"
    status: completed
  - id: screen-rankings
    content: "Phase 4d: Redesign RankingsScreen with leaderboard UI"
    status: completed
  - id: screen-players
    content: "Phase 4e: Redesign PlayersScreen + extract RequestAccessModal"
    status: completed
  - id: screen-player-detail
    content: "Phase 4f: Redesign PlayerDetailScreen"
    status: completed
  - id: screen-admin
    content: "Phase 4g: Redesign AdminRequestsScreen"
    status: completed
  - id: cleanup-polish
    content: "Phase 5: Delete legacy files, add animations/pull-to-refresh/hover states/dark mode wiring, final cleanup"
    status: completed
isProject: false
---

# Complete UI Redesign Plan

## Current Problems

- **Massive duplication**: Every screen has 100-200 lines of `StyleSheet.create()` at the bottom, repeating the same card/button/pill/input patterns. Every screen duplicates its entire JSX tree via `isDesktop ? (...desktop...) : (...mobile...)` ternaries, nearly doubling each file's size.
- **No dark mode**: Only a `light` theme exists in [`constants/colors.ts`](frontend/constants/colors.ts).
- **No reusable UI components**: Buttons, cards, inputs, badges, stat cards, section headers are all inlined in each screen.
- **No loading states**: Plain "Loading..." text, no skeletons or shimmer.
- **No animations**: `react-native-reanimated` is installed but never used.
- **No web polish**: No hover/focus states, no cursor pointers.

## New Visual Identity

Replace the current orange-red (#FF4D1C) with a refined, sporty-but-clean palette:

- **Primary**: Indigo (#6366F1) -- trustworthy, competitive, modern
- **Neutrals**: Slate scale (slate-50 through slate-950) -- sophisticated gray with a cool undertone
- **Success/Wins**: Emerald (#10B981)
- **Danger/Losses**: Rose (#F43F5E)
- **Warning**: Amber (#F59E0B)
- **Dark mode**: Built-in from day one via CSS `light-dark()` variables
- **Typography**: Keep Inter (already loaded), with Tailwind's font utility classes
- **Border radius**: Consistent scale via Tailwind (`rounded-lg`, `rounded-xl`, `rounded-2xl`)

## Architecture

```mermaid
graph TD
    subgraph infra [Infrastructure Layer]
        GlobalCSS["global.css\n(design tokens, light/dark)"]
        TW["tw/index.tsx\n(CSS-wrapped RN components)"]
        Metro["metro.config.js\n(NativeWind)"]
        PostCSS["postcss.config.mjs"]
    end

    subgraph uikit [Reusable UI Kit]
        Button["Button"]
        Card["Card"]
        Input["Input"]
        Badge["Badge"]
        StatCard["StatCard"]
        Dialog["Dialog"]
        Skeleton["Skeleton"]
        EmptyState["EmptyState"]
        PageLayout["PageLayout"]
    end

    subgraph screens [Screens - Drastically Simplified]
        Auth["AuthScreen"]
        Sessions["SessionsScreen"]
        SessionDetail["SessionDetailScreen"]
        Rankings["RankingsScreen"]
        Players["PlayersScreen"]
        PlayerDetail["PlayerDetailScreen"]
        Admin["AdminRequestsScreen"]
    end

    GlobalCSS --> TW
    TW --> uikit
    uikit --> screens
```

Key architectural change: **responsive layouts via Tailwind classes** (`md:flex-row`, `lg:max-w-5xl`) replace the current `isDesktop ? ... : ...` JSX duplication pattern. Each screen will have ONE layout tree instead of two.

---

## Phase 1: NativeWind Infrastructure

Install and configure the styling pipeline. Files to create/modify:

- **Install packages**: `tailwindcss@^4`, `nativewind@5.0.0-preview.2`, `react-native-css@0.0.0-nightly.5ce6396`, `@tailwindcss/postcss`, `tailwind-merge`, `clsx`
- **Add `lightningcss` resolution** in [`package.json`](frontend/package.json)
- **Create [`frontend/metro.config.js`](frontend/metro.config.js)**: Wrap default config with `withNativewind`
- **Create [`frontend/postcss.config.mjs`](frontend/postcss.config.mjs)**: Register `@tailwindcss/postcss`
- **Create [`frontend/global.css`](frontend/global.css)**: Tailwind imports + design tokens (colors, fonts, spacing) with `light-dark()` for dark mode
- **Create [`frontend/tw/index.tsx`](frontend/tw/index.tsx)**: CSS-wrapped View, Text, Pressable, ScrollView, TextInput, Link (per the NativeWind v5 skill)
- **Update [`frontend/app/_layout.tsx`](frontend/app/_layout.tsx)**: Import `global.css`

## Phase 2: Reusable UI Component Library

Create `frontend/components/ui/` with small, focused components. Each under 150 LOC:

| Component | Purpose | Replaces |
|---|---|---|
| `Button.tsx` | Primary, secondary, ghost, destructive variants with size options | Ad-hoc Pressable+Text combos in every screen |
| `Card.tsx` | Content card container with optional header | Repeated card styling (18px radius, border, bg) |
| `Input.tsx` | Text input with label and optional error | Repeated TextInput styling |
| `Badge.tsx` | Status pills (Live, Archived, Pending, etc.) | `statusPill` / `statusPillMuted` patterns |
| `StatCard.tsx` | Metric display (value + label) | `summaryMetric` / `statsMetric` blocks |
| `EmptyState.tsx` | Centered message with optional action | Plain text "No X yet." states |
| `Skeleton.tsx` | Shimmer loading placeholder | "Loading..." text |
| `SectionHeader.tsx` | Title + optional count/action | Repeated section header patterns |
| `Dialog.tsx` | Modernized modal with animation | [`OverlayDialog.tsx`](frontend/features/shared/OverlayDialog.tsx) |
| `PageLayout.tsx` | Responsive page frame with max-width centering | [`responsive.tsx`](frontend/features/shared/responsive.tsx) helpers |
| `Avatar.tsx` | Player avatar with letter + color | [`PlayerTag.tsx`](frontend/components/PlayerTag.tsx) |

## Phase 3: Layout & Navigation

- **Rewrite [`frontend/app/(app)/(tabs)/_layout.tsx`](frontend/app/(app)/(tabs)/_layout.tsx)**: Styled sidebar on desktop, clean bottom bar on mobile, using the new color tokens
- **Simplify or remove [`responsive.tsx`](frontend/features/shared/responsive.tsx)**: Keep `useResponsiveLayout()` hook but drop `ResponsiveView`/`ResponsiveScrollView`/`ResponsiveInset` wrappers in favor of Tailwind responsive classes + `PageLayout`

## Phase 4: Screen Redesign

Rewrite each screen using the new UI kit. Key change: **single JSX tree with Tailwind responsive classes** instead of duplicated desktop/mobile trees.

- **[`AuthScreen.tsx`](frontend/features/auth/AuthScreen.tsx)** (~290 LOC -> ~120 LOC): Clean split layout, modern form card with better spacing
- **[`SessionsScreen.tsx`](frontend/features/sessions/SessionsScreen.tsx)** (~755 LOC -> ~250 LOC): Card grid, extract `CreateSessionModal` to its own file, use Badge/EmptyState/Skeleton
- **[`SessionDetailScreen.tsx`](frontend/features/sessions/SessionDetailScreen.tsx)** (~557 LOC -> ~220 LOC): Better match cards with clearer win buttons, roster badges, extract `MatchCard` component
- **[`RankingsScreen.tsx`](frontend/features/rankings/RankingsScreen.tsx)** (~423 LOC -> ~180 LOC): Proper leaderboard rows with hover states, podium highlight for top 3
- **[`PlayersScreen.tsx`](frontend/features/players/PlayersScreen.tsx)** (~758 LOC -> ~220 LOC): Extract `RequestAccessModal` to its own file, use Avatar/Badge/EmptyState
- **[`PlayerDetailScreen.tsx`](frontend/features/players/PlayerDetailScreen.tsx)** (~383 LOC -> ~160 LOC): Profile-style hero, cleaner battle history list
- **[`AdminRequestsScreen.tsx`](frontend/features/admin/AdminRequestsScreen.tsx)**: Clean review queue cards

## Phase 5: Cleanup & Polish

- **Delete** [`constants/colors.ts`](frontend/constants/colors.ts) (replaced by CSS variables)
- **Delete** [`components/PlayerTag.tsx`](frontend/components/PlayerTag.tsx) (replaced by `Avatar.tsx`)
- **Delete** [`features/shared/OverlayDialog.tsx`](frontend/features/shared/OverlayDialog.tsx) (replaced by `Dialog.tsx`)
- **Add subtle reanimated animations**: Screen entrance fades, card press feedback, skeleton shimmer
- **Add pull-to-refresh** on list screens (Sessions, Rankings, Players)
- **Add web hover/focus states** via Tailwind `hover:` and `focus:` prefixes
- **Dark mode toggle**: Wire up `useColorScheme()` to auto-detect system preference

## Execution Order

Phases 1-2 are foundational and must come first. Phase 3-4 can proceed screen-by-screen. Phase 5 is final cleanup after all screens are converted. Within Phase 4, screens are independent and can be done in any order. Recommend starting with `AuthScreen` (simplest) to validate the full pipeline end-to-end.
