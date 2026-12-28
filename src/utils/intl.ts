/**
 * 国际化格式化工具（语言与时区感知）
 *
 * 统一通过标准 Intl API 格式化日期、时间、数字与相对时间，
 * 避免裸 `toLocaleString()` 导致与当前界面语言或用户时区偏好脱节。
 *
 * @module utils/intl
 */

import { getActivePinia } from 'pinia'
import * as localesModule from '@/locales'
import { useSettingStore } from '@/store/modules/setting'

export type SupportedIntlLocale = 'zh-CN' | 'en-US'
export type DateInput = Date | string | number | null | undefined

const DEFAULT_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
}

const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}

const RELATIVE_TIME_UNITS: ReadonlyArray<{
  unit: Intl.RelativeTimeFormatUnit
  seconds: number
}> = [
  { unit: 'year', seconds: 365 * 24 * 60 * 60 },
  { unit: 'month', seconds: 30 * 24 * 60 * 60 },
  { unit: 'week', seconds: 7 * 24 * 60 * 60 },
  { unit: 'day', seconds: 24 * 60 * 60 },
  { unit: 'hour', seconds: 60 * 60 },
  { unit: 'minute', seconds: 60 }
]

const pad2 = (n: number): string => String(n).padStart(2, '0')

const normalizeLocaleTag = (raw?: string | null): SupportedIntlLocale | null => {
  if (!raw || typeof raw !== 'string') return null
  const lower = raw.trim().toLowerCase()
  if (!lower) return null
  if (lower.startsWith('en')) return 'en-US'
  if (lower.startsWith('zh')) return 'zh-CN'
  return null
}

/** 安全读取 vue-i18n 当前 locale（兼容单测仅 mock `$t` 未暴露默认导出的场景） */
const readI18nLocale = (): string | null => {
  try {
    const i18nInstance = (localesModule as { default?: { global?: { locale?: unknown } } }).default
    const locale = i18nInstance?.global?.locale
    if (typeof locale === 'string') return locale
    if (locale && typeof locale === 'object' && 'value' in locale) {
      const value = (locale as { value?: unknown }).value
      return typeof value === 'string' ? value : null
    }
  } catch {
    // 单测局部 mock @/locales 时跳过
  }
  return null
}

/** 安全读取 html lang 属性 */
const readHtmlLang = (): string | null => {
  if (typeof document === 'undefined') return null
  return document.documentElement?.lang || null
}

/** 解析当前激活的 BCP 47 语言标签（优先 i18n，回退 html lang，默认 `'zh-CN'`） */
export function getActiveLocale(): SupportedIntlLocale {
  return normalizeLocaleTag(readI18nLocale()) ?? normalizeLocaleTag(readHtmlLang()) ?? 'zh-CN'
}

/** 判断字符串是否为当前运行环境认可的 IANA 时区 */
export function isValidTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim()
  if (!trimmed) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date(0))
    return true
  } catch {
    return false
  }
}

/** 获取运行环境默认系统时区 */
export function getSystemTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz && isValidTimeZone(tz)) return tz
  } catch {
    // 极少数受限环境回退 UTC
  }
  return 'UTC'
}

/** 获取当前生效的时区（优先用户 setting 偏好，空或非法时回退系统时区） */
export function getActiveTimeZone(): string {
  try {
    if (getActivePinia()) {
      const preferred = useSettingStore().timeZone
      if (typeof preferred === 'string' && preferred.trim() && isValidTimeZone(preferred)) {
        return preferred.trim()
      }
    }
  } catch {
    // store 尚未激活或测试环境未挂载 Pinia 时回退系统时区
  }
  return getSystemTimeZone()
}

/**
 * 统一日期解析：兼容 Date、epoch 毫秒（含 10 位及以上数字串）、
 * 带微秒的 LocalDateTime ISO 串，以及旧版 Safari 不识别的空格分隔日期时间串。
 */
export function parseDateInput(value?: DateInput): Date | null {
  if (value === undefined || value === null || value === '') return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  let date: Date
  if (typeof value === 'number' || /^\d{10,}$/.test(String(value))) {
    date = new Date(Number(value))
  } else {
    date = new Date(
      String(value)
        .replace(/\.\d+/, '')
        .replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, '$1T')
    )
  }
  return Number.isNaN(date.getTime()) ? null : date
}

/** 在指定时区（默认当前激活时区）下格式化为 `YYYY-MM-DD HH:mm:ss` */
export function formatDateTimeParts(date: Date, timeZone?: string): string {
  const tz = timeZone && isValidTimeZone(timeZone) ? timeZone.trim() : getActiveTimeZone()
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(date)
    const map: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {}
    for (const part of parts) {
      map[part.type] = part.value
    }
    if (map.year && map.month && map.day && map.hour && map.minute && map.second) {
      return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`
    }
  } catch {
    // 回退本地 Date 分量
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

const resolveTimeZoneOption = (options?: Intl.DateTimeFormatOptions): string => {
  if (options?.timeZone && isValidTimeZone(options.timeZone)) {
    return options.timeZone.trim()
  }
  return getActiveTimeZone()
}

/** 按当前语言与时区格式化日期时间；空/非法输入返回 `'-'` */
export function formatDateTime(val?: DateInput, options?: Intl.DateTimeFormatOptions): string {
  const date = parseDateInput(val)
  if (!date) return '-'
  const locale = getActiveLocale()
  const timeZone = resolveTimeZoneOption(options)
  const resolvedOptions: Intl.DateTimeFormatOptions = options
    ? { ...options, timeZone }
    : { ...DEFAULT_DATE_TIME_OPTIONS, timeZone }
  try {
    return new Intl.DateTimeFormat(locale, resolvedOptions).format(date)
  } catch {
    return formatDateTimeParts(date, timeZone)
  }
}

/** 按当前语言与时区格式化日期；空/非法输入返回 `'-'` */
export function formatDate(val?: DateInput, options?: Intl.DateTimeFormatOptions): string {
  const date = parseDateInput(val)
  if (!date) return '-'
  const locale = getActiveLocale()
  const timeZone = resolveTimeZoneOption(options)
  const resolvedOptions: Intl.DateTimeFormatOptions = options
    ? { ...options, timeZone }
    : { ...DEFAULT_DATE_OPTIONS, timeZone }
  try {
    return new Intl.DateTimeFormat(locale, resolvedOptions).format(date)
  } catch {
    return formatDateTimeParts(date, timeZone).slice(0, 10)
  }
}

/** 按当前语言格式化数字；空/非有限数值返回 `'-'` */
export function formatNumber(
  val?: number | string | null,
  options?: Intl.NumberFormatOptions
): string {
  if (val === undefined || val === null || val === '') return '-'
  const num = Number(val)
  if (!Number.isFinite(num)) return '-'
  try {
    return new Intl.NumberFormat(getActiveLocale(), options).format(num)
  } catch {
    return String(num)
  }
}

/** 按当前语言格式化相对时间（如「3 分钟前」「2 days ago」）；空/非法输入返回 `'-'` */
export function formatRelativeTime(val?: DateInput, base?: DateInput): string {
  const target = parseDateInput(val)
  if (!target) return '-'
  const reference = base === undefined ? new Date() : parseDateInput(base)
  if (!reference) return '-'
  const diffSeconds = Math.round((target.getTime() - reference.getTime()) / 1000)
  const absSeconds = Math.abs(diffSeconds)
  try {
    const rtf = new Intl.RelativeTimeFormat(getActiveLocale(), { numeric: 'auto' })
    for (const item of RELATIVE_TIME_UNITS) {
      if (absSeconds >= item.seconds) {
        return rtf.format(Math.round(diffSeconds / item.seconds), item.unit)
      }
    }
    return rtf.format(diffSeconds, 'second')
  } catch {
    return formatDateTime(target)
  }
}
