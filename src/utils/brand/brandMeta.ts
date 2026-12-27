/**
 * 品牌信息纯函数工具：支撑单点白标配置（仅修改 AppConfig.systemInfo.name 即可自动切换字标与徽标）
 *
 * @module utils/brand/brandMeta
 */

const DEFAULT_BRAND_NAME = 'Mugsun'
const ASCII_PRINTABLE_RE = /^[\x20-\x7e]+$/

/** 判断当前品牌名是否为默认 Mugsun 品牌（为空或忽略大小写匹配） */
export function isDefaultMugsunBrand(name?: string | null): boolean {
  const trimmed = String(name ?? '').trim()
  return trimmed.length === 0 || trimmed.toLowerCase() === DEFAULT_BRAND_NAME.toLowerCase()
}

/** 格式化品牌字标：纯 ASCII 英文转为大写，含中文/非 ASCII 字符则保留原文 */
export function formatBrandWordmark(name?: string | null): string {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) return DEFAULT_BRAND_NAME.toUpperCase()
  return ASCII_PRINTABLE_RE.test(trimmed) ? trimmed.toUpperCase() : trimmed
}

/** 提取无自定义 Logo 时的 1-2 位徽标缩写 */
export function getBrandMonogram(name?: string | null): string {
  const trimmed = String(name ?? '').trim()
  if (!trimmed) return 'M'
  if (!ASCII_PRINTABLE_RE.test(trimmed[0])) {
    return trimmed[0]
  }
  const words = trimmed.split(/[\s_-]+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  return trimmed.slice(0, 2).toUpperCase()
}
