import { onActivated, shallowRef, watch } from 'vue'
import { useSettingStore } from '@/store/modules/setting'

// OL 的填充色需要六位 hex。兼容 CSS 变量中的短 hex、逗号及空格分隔的 RGB，
// 透明边框转成 Canvas / ECharts 都能识别的 rgba，未解析的 var() 等由调用处兜底。
function colorValue(raw: string, allowAlpha: boolean) {
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw
  if (/^#[0-9a-f]{3}$/i.test(raw))
    return (
      '#' +
      raw
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')
    )
  const rgb = raw.match(
    /^rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
  )
  if (!rgb) return
  const channels = rgb.slice(1, 4).map(Number)
  if (channels.some((n) => n > 255)) return
  const opacity = rgb[4] ?? '1'
  const alpha = opacity.endsWith('%') ? Number(opacity.slice(0, -1)) / 100 : Number(opacity)
  if (!(alpha >= 0 && alpha <= 1)) return
  if (alpha !== 1) return allowAlpha ? `rgba(${channels.join(', ')}, ${alpha})` : undefined
  return '#' + channels.map((n) => n.toString(16).padStart(2, '0')).join('')
}

/** 每次解析只获取一次根样式。主题尚未装载时也必须向绘图引擎提供有效颜色。 */
export function readRuntimePalette(dark: boolean) {
  const style =
    typeof document !== 'undefined' && typeof getComputedStyle === 'function'
      ? getComputedStyle(document.documentElement)
      : undefined
  const color = (token: string, light: string, night: string, alpha = false) =>
    colorValue(style?.getPropertyValue(token).trim() ?? '', alpha) ?? (dark ? night : light)
  return {
    dark,
    primary: color('--el-color-primary', '#2b5ae0', '#5b8af9'),
    text: color('--art-gray-900', '#1d2129', '#f1f5f9'),
    muted: color('--el-text-color-regular', '#5c667a', '#94a3b8'),
    border: color('--art-card-border', '#edf0f5', 'rgba(255, 255, 255, 0.08)', true),
    track: color('--art-gray-400', '#cbd5e1', '#3d4559'),
    surface: color('--el-bg-color', '#ffffff', '#141720'),
    overlay: color('--el-bg-color-overlay', '#ffffff', '#1e2330'),
    success: color('--el-color-success', '#0e9f6e', '#34d399'),
    danger: color('--el-color-danger', '#dc2626', '#f87171'),
    warning: color('--el-color-warning', '#d97706', '#fbbf24'),
    unreachable: color('--el-color-danger-dark-2', '#be123c', '#fb7185'),
    unknown: color('--el-color-info', '#94a3b8', '#64748b'),
    backdrop: color('--el-bg-color-page', '#f2efe8', '#0f131d'),
    sketch: color('--el-color-primary', '#2563eb', '#5b8af9'),
    query: color('--el-color-warning', '#f97316', '#fbbf24'),
    heat: color('--el-color-danger', '#ef4444', '#f87171'),
    buffer: color('--el-color-warning-dark-2', '#b45309', '#fcd34d')
  }
}

export function useRuntimePalette() {
  const settings = useSettingStore()
  const palette = shallowRef(readRuntimePalette(settings.isDark))
  const refresh = () => {
    palette.value = readRuntimePalette(settings.isDark)
  }
  watch([() => settings.isDark, () => settings.systemThemeColor], refresh, { flush: 'post' })
  onActivated(refresh)
  return palette
}
