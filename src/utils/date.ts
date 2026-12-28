/**
 * 时间/时长展示格式化工具
 * 表格时间列统一口径：后端 ISO 串（带 T 与微秒）/epoch 毫秒 → 'YYYY-MM-DD HH:mm:ss'
 * 时区跟随 {@link getActiveTimeZone}（用户设置偏好，默认系统时区）
 *
 * @module utils/date
 */

import { $t } from '@/locales'
import { formatDateTimeParts, parseDateInput } from '@/utils/intl'

/** 表格时间列统一格式化：ISO 串/epoch 毫秒 → 'YYYY-MM-DD HH:mm:ss'；空/非法 → '-' */
export function formatTableTime(v?: string | number | null): string {
  const d = parseDateInput(v)
  if (!d) return '-'
  return formatDateTimeParts(d)
}

/** 表格日期列：同 formatTableTime 的解析口径，只取 'YYYY-MM-DD'；空/非法 → '-' */
export function formatTableDate(v?: string | number | null): string {
  const full = formatTableTime(v)
  return full === '-' ? full : full.slice(0, 10)
}

/** 秒数 → 可读有效期（2592000 → 30 天；86400 → 1 天；不足 1 天按小时；再不足按分钟）；空/非法 → '-' */
export function formatSecondsDuration(v?: number | null): string {
  if (v === undefined || v === null || Number.isNaN(Number(v)) || Number(v) <= 0) return '-'
  const s = Number(v)
  const days = s / 86400
  if (days >= 1) {
    return $t(
      'utils.date.day',
      { value: Number.isInteger(days) ? days : days.toFixed(1) },
      { plural: days }
    )
  }
  const hours = s / 3600
  if (hours >= 1) {
    return $t(
      'utils.date.hour',
      { value: Number.isInteger(hours) ? hours : hours.toFixed(1) },
      { plural: hours }
    )
  }
  const minutes = Math.max(1, Math.round(s / 60))
  return $t('utils.date.minute', { value: minutes }, { plural: minutes })
}
