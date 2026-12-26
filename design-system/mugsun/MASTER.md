# Mugsun PC Design System Reference

> Design tokens, surface layers, typography, `1366×768` table width presets, icon rules, and custom SVG empty-state components live in `src/assets/styles/core/*`, `src/constants/table.ts`, and `src/components/core/others/art-illustration/`.

## Quick Reference

- **Style**: Calm Precision — restrained surface contrast and clear operational hierarchy
- **Light Surfaces**: Canvas `#F4F6F9` -> Elevated Card `#FFFFFF` -> Subtle / Table Header `#F7F8FA`
- **Dark Surfaces**: Canvas `#0B0D12` -> Elevated Card `#141720` -> Subtle / Table Header `#1B1F2B`
- **Default Primary**: `#2B5AE0` (WCAG 2.1 AA >= 5.6:1 on white, paired with `src/assets/brand/theme/2b5ae0-*`)
- **Default Control Height**: `32px`
- **Typography**: Inter + PingFang SC / Microsoft YaHei + JetBrains Mono (`tabular-nums` mandatory on tables, KPIs, and timestamps)
- **Icon System**: 100% Remix Icon (`ri:*`) + `ArtIllustration` bespoke duotone SVG empty-state system
