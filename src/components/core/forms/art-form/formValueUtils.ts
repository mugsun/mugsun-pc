import { toRaw } from 'vue'
import { cloneFormValue } from '@/utils/form/deepClone'

export interface SanitizeOutputOptions {
  /** 移除空字符串 */
  removeEmptyString: boolean
  /** 移除空数组 */
  removeEmptyArray: boolean
  /** 移除清洗后为空的对象 */
  removeEmptyObject: boolean
  /** 移除空富文本占位内容，如 <p><br></p> */
  removeEmptyRichText: boolean
  /** 保留数字 0 这类有效值 */
  keepZero: boolean
  /** 保留 false 这类有效值 */
  keepFalse: boolean
}

type Model = Record<string, unknown>
type Container = Model | unknown[]
type Segment = string | number

function isPlainObject(value: unknown): value is Model {
  if (value === null || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === null || prototype === Object.prototype
}

function parsePath(path: string): Segment[] {
  const segments = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
  if (segments.some((key) => ['__proto__', 'constructor', 'prototype'].includes(key))) return []
  return segments.map((key) => (/^\d+$/.test(key) ? Number(key) : key))
}

function readPath(model: Model, path: Segment[]) {
  return path.reduce<unknown>((current, key) => {
    if (Array.isArray(current) && typeof key === 'number') return current[key]
    if (isPlainObject(current) && Object.hasOwn(current, key)) return current[key]
    return undefined
  }, model)
}

export function getFieldValue(model: Model, path: string) {
  return readPath(model, parsePath(path))
}

export function deleteFieldValue(model: Model, path: string) {
  const segments = parsePath(path)
  const last = segments.pop()
  if (last === undefined) return
  const parent = readPath(model, segments)
  if (Array.isArray(parent) && typeof last === 'number') parent.splice(last, 1)
  else if (isPlainObject(parent)) delete parent[last]
}

export function setFieldValue(model: Model, path: string, value: unknown) {
  if (value === '' || value === undefined) return deleteFieldValue(model, path)
  const segments = parsePath(path)
  let current: Container = model
  for (const [i, segment] of segments.entries()) {
    const nextSegment = segments[i + 1]
    if (nextSegment === undefined) {
      Reflect.set(current, segment, value)
      return
    }
    const existing: unknown = Object.hasOwn(current, segment)
      ? Reflect.get(current, segment)
      : undefined
    const next =
      typeof nextSegment === 'number'
        ? Array.isArray(existing)
          ? existing
          : []
        : isPlainObject(existing)
          ? existing
          : {}
    if (existing !== next) Reflect.set(current, segment, next)
    current = next
  }
}

const isRichTextEmpty = (value: string) => {
  if (/<(img|video|audio|iframe|embed|object)\b/i.test(value)) {
    return false
  }

  // 去掉编辑器常见占位标签后再判断是否还有实际内容。
  return (
    value
      .replace(/&nbsp;/gi, '')
      .replace(/<br\s*\/?>/gi, '')
      .replace(/<[^>]*>/g, '')
      .trim() === ''
  )
}

export function sanitizeOutputValue(value: unknown, options: SanitizeOutputOptions): unknown {
  const raw = toRaw(value)
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? undefined : new Date(raw.getTime())
  if (Array.isArray(raw)) {
    const items = raw
      .map((item) => sanitizeOutputValue(item, options))
      .filter((item) => item !== undefined)
    return !items.length && options.removeEmptyArray ? undefined : items
  }
  if (isPlainObject(raw)) {
    const entries = Object.entries(raw)
      .map(([key, item]) => [key, sanitizeOutputValue(item, options)] as const)
      .filter(([, item]) => item !== undefined)
    return !entries.length && options.removeEmptyObject ? undefined : Object.fromEntries(entries)
  }
  if (
    typeof raw === 'string' &&
    ((options.removeEmptyString && raw.trim() === '') ||
      (options.removeEmptyRichText && isRichTextEmpty(raw)))
  )
    return undefined
  if ((raw === 0 && !options.keepZero) || (raw === false && !options.keepFalse)) return undefined
  return raw == null ? undefined : cloneFormValue(raw)
}
