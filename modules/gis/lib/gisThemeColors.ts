/** Return concrete sRGB colors. Map engines cannot resolve CSS custom properties themselves. */
const tokens = {
  primary: ['--el-color-primary', 'rgb(37, 99, 235)', 'rgb(96, 165, 250)'],
  warning: ['--el-color-warning', 'rgb(217, 119, 6)', 'rgb(251, 191, 36)'],
  danger: ['--el-color-danger', 'rgb(220, 38, 38)', 'rgb(248, 113, 113)'],
  success: ['--el-color-success', 'rgb(22, 163, 74)', 'rgb(74, 222, 128)'],
  info: ['--el-color-info', 'rgb(100, 116, 139)', 'rgb(148, 163, 184)'],
  text: ['--el-text-color-primary', 'rgb(15, 23, 42)', 'rgb(241, 245, 249)'],
  background: ['--el-bg-color', 'rgb(255, 255, 255)', 'rgb(20, 23, 30)'],
  border: ['--el-border-color', 'rgb(203, 213, 225)', 'rgb(71, 85, 105)']
} as const

type BaseToken = keyof typeof tokens
const keys = Object.keys(tokens) as BaseToken[]
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v))

function channels(value: string): number[] | undefined {
  const raw = value.trim()
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(raw)) {
    const digits = raw.length <= 5 ? raw.slice(1).replace(/./g, '$&$&') : raw.slice(1)
    const parts = digits.match(/../g)?.map((pair) => Number.parseInt(pair, 16))
    if (parts?.length === 4) parts[3] /= 255
    return parts
  }
  const match = /^rgba?\(([^()]+)\)$/i.exec(raw)
  if (!match) return
  const items = match[1].trim().split(/\s*[,/]\s*|\s+/)
  if (items.length < 3 || items.length > 4) return
  if (!items.every((item) => /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(item))) return
  const values = items.map((item, i) => {
    const max = i === 3 ? 1 : 255
    const n = Number.parseFloat(item)
    const v = clamp(item.endsWith('%') ? (n / 100) * max : n, max)
    return i === 3 ? v : Math.round(v)
  })
  return values
}

function css([r, g, b, a = 1]: number[], alpha?: number): string {
  if (alpha === undefined && a === 1) return `rgb(${r}, ${g}, ${b})`
  const opacity = alpha !== undefined && Number.isFinite(alpha) ? clamp(alpha, 1) : a
  return `rgba(${r}, ${g}, ${b}, ${Number(opacity.toFixed(4))})`
}

export function withGisColorAlpha(color: string, alpha: number): string {
  return css(channels(color) ?? channels(getGisThemePalette().primary)!, alpha)
}

export function getGisThemePalette() {
  const root = typeof document !== 'undefined' ? document.documentElement : undefined
  const dark =
    !!root && (root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark')
  const style = root && typeof getComputedStyle === 'function' ? getComputedStyle(root) : undefined
  const colors = {} as Record<BaseToken, string>
  for (const key of keys) {
    const [variable, light, night] = tokens[key]
    const values = channels(style?.getPropertyValue(variable) || '')
    colors[key] = values ? css(values) : dark ? night : light
  }
  return {
    ...colors,
    dark,
    sketch: colors.primary,
    measure: colors.warning,
    selection: colors.danger,
    query: colors.primary,
    buffer: colors.warning,
    heat: colors.danger,
    backdrop: colors.background,
    gradient: [colors.primary, colors.success, colors.warning, colors.danger]
  }
}

export type GisThemePalette = ReturnType<typeof getGisThemePalette>
export type GisThemeToken = Exclude<keyof GisThemePalette, 'dark' | 'gradient'>

export function resolveGisThemeColor(token: string, alpha?: number): string {
  const palette = getGisThemePalette()
  const key = keys.find((k) => tokens[k][0] === token) ?? token
  const value = Object.hasOwn(palette, key) ? palette[key as GisThemeToken] : undefined
  const color = typeof value === 'string' ? value : palette.primary
  return alpha === undefined ? color : withGisColorAlpha(color, alpha)
}

// One observer for all mounted maps. Style callbacks keep a local palette per layer.
type Listener = (palette: GisThemePalette) => void
const listeners = new Set<Listener>()
let observer: MutationObserver | undefined

export function subscribeGisThemeChange(cb: Listener): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  const listener: Listener = (palette) => cb(palette)
  listeners.add(listener)
  if (!observer) {
    let previous = getGisThemePalette()
    observer = new MutationObserver(() => {
      const palette = getGisThemePalette()
      if (palette.dark === previous.dark && keys.every((key) => palette[key] === previous[key]))
        return
      previous = palette
      listeners.forEach((notify) => notify(palette))
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style']
    })
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      observer?.disconnect()
      observer = undefined
    }
  }
}
