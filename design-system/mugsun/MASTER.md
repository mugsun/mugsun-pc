# Mugsun PC Design System Reference

> Design tokens, surface layers, typography, `1366×768` table width presets, icon rules, and custom SVG empty-state components live in `src/assets/styles/core/*`, `src/constants/table.ts`, and `src/components/core/others/art-illustration/`.

## Quick Reference

- **Style**: Refined Enterprise Precision — border-first clarity, strict 4px control rhythm, and cool-slate surface hierarchy
- **Root Grid**: `html { font-size: 16px }` (`1rem = 16px`, zero Tailwind rem shrinkage) with `body { font-size: 14px }`
- **Typography**: `'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', sans-serif` + `JetBrains Mono` (`tabular-nums` mandatory on tables, pagination, KPIs, and timestamps)
- **Control Height Scale (4px grid)**: XS `24px` / Small `28px` (`12px`, `0 10px`, `5px` radius) / Default `32px` (`13px / 500`, `0 12px`, `6px` radius, `6px` icon gap, `8px` sibling margin) / Large `36px` (`14px`, `0 16px`, `6px` radius) / Hero CTA `40px`
- **Concentric Radius Scale**: Micro `4px` (`--art-radius-xs`) -> Control `6px` (`--art-radius-sm`) -> Card / Popover `8px` (`--art-radius-md`, `--custom-radius: 0.5rem`) -> Dashboard Card / Dialog `10px` (`--art-radius-lg`)
- **Light Surfaces**: Canvas `#F4F6F9` -> Card `#FFFFFF` -> Subtle / Table Header `#F7F8FA` -> Overlay `#FFFFFF`; Hairline `#E5E9F0`, Control Border `#D6DCE6` (hover `#B8C2D4`), Soft Focus Ring `14%` primary halo
- **Dark Surfaces**: Canvas `#0B0D12` -> Card `#141720` -> Subtle / Table Header `#1B1F2B` -> Overlay `#1E2330`; Hairline `rgba(255,255,255,0.08)`, Control Surface `rgba(255,255,255,0.045)` + Border `rgba(255,255,255,0.13)` (hover `0.22`), Focus Ring `24%` primary halo
- **Primary & Dark Accent Split**: Light `#2B5AE0` (WCAG 2.1 AA `5.77:1` on white, synced 1:1 with `src/assets/brand/theme/2b5ae0-*`); Dark solid primary buttons use calibrated `color-mix(primary 90%, white)` (`>= 4.7:1` white text), while `--art-primary-text` / `--theme-color` (`color-mix(primary 58%, white)`, `>= 6.9:1` on `#141720`) is reserved strictly for text, links, and active icons
- **Dialogs & Tables**: Edge-to-edge `.el-dialog` bands (`padding: 0`, header `14px 20px`, body `18px 20px`, footer `12px 20px`, centered `28×28px` close button); `.el-card.art-table-card` (`14px 16px` padding); clearly visible sticky column shadows in both Light and Dark themes
- **Icon System**: 100% Remix Icon (`ri:*`) + `ArtIllustration` bespoke duotone SVG empty-state system
