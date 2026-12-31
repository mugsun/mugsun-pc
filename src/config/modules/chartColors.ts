import { getCssVar, rgbToHex } from '@/utils/ui/colors'

const chartTokens = {
  primary: '--el-color-primary',
  muted: '--el-color-info-light-3',
  secondary: '--el-color-info'
} as const

type ChartTone = keyof typeof chartTokens
type Rgb = [number, number, number]

// SSR 或样式表尚未加载时，沿用工作台的默认品牌蓝和中性色。
const fallback: Record<ChartTone, { light: Rgb; dark: Rgb }> = {
  primary: { light: [43, 90, 224], dark: [91, 138, 249] },
  muted: { light: [148, 163, 184], dark: [100, 116, 139] },
  secondary: { light: [71, 85, 105], dark: [148, 163, 184] }
}

export function resolveChartColor(tone: ChartTone, isDark: boolean): string {
  // Canvas 不解析 var()，每次重绘读取根节点的当前主题值。
  if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
    const value = getCssVar(chartTokens[tone]).trim()
    if (value && !value.startsWith('var(')) return value
  }
  return rgbToHex(...fallback[tone][isDark ? 'dark' : 'light']).toUpperCase()
}
