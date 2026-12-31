import { cloneFormValue } from '@/utils/form/deepClone'

export type SearchModel = Record<string, unknown>

export interface SanitizeOutputOptions {
  removeEmptyString: boolean
  removeEmptyArray: boolean
  removeEmptyObject: boolean
  removeEmptyRichText: boolean
  keepZero: boolean
  keepFalse: boolean
}

export const defaultSanitizeOptions: Readonly<SanitizeOutputOptions> = {
  removeEmptyString: true,
  removeEmptyArray: true,
  removeEmptyObject: true,
  removeEmptyRichText: true,
  keepZero: true,
  keepFalse: true
}

interface FilterItem {
  key: string
  label?: unknown
  type?: string
  hidden?: boolean
  options?: unknown
  props?: SearchModel
}

export interface FilterChip {
  key: string
  label: string
  displayValue: string
}

function isRecord(value: unknown): value is SearchModel {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isRichTextEmpty(value: string) {
  if (/<(img|video|audio|iframe|embed|object)\b/i.test(value)) return false
  return value.replace(/&nbsp;|<[^>]*>/gi, '').trim() === ''
}

// 查询参数与摘要共用清洗规则，保留有效的 0、false 及日期类型。
function sanitizeValue(value: unknown, options: SanitizeOutputOptions): unknown {
  if (value == null) return undefined
  if (value instanceof Date) return new Date(value.getTime())
  if (Array.isArray(value)) {
    const values = value.map((v) => sanitizeValue(v, options)).filter((v) => v !== undefined)
    return options.removeEmptyArray && !values.length ? undefined : values
  }
  if (isRecord(value)) {
    const fields = sanitizeSearchOutput(value, options)
    return options.removeEmptyObject && !Object.keys(fields).length ? undefined : fields
  }
  if (typeof value === 'string') {
    if (options.removeEmptyString && !value.trim()) return undefined
    if (options.removeEmptyRichText && isRichTextEmpty(value)) return undefined
  }
  if ((value === 0 && !options.keepZero) || (value === false && !options.keepFalse))
    return undefined
  return value
}

export function sanitizeSearchOutput(
  model: SearchModel,
  options: SanitizeOutputOptions = defaultSanitizeOptions
): SearchModel {
  const entries = Object.entries(model)
    .map(([key, value]) => [key, sanitizeValue(value, options)] as const)
    .filter(([, value]) => value !== undefined)
  return Object.fromEntries(entries)
}

export function isActiveFilterValue(value: unknown): boolean {
  return sanitizeValue(value, defaultSanitizeOptions) !== undefined
}

function findOptionLabel(nodes: unknown, value: unknown, config: SearchModel): string | undefined {
  if (!Array.isArray(nodes)) return
  const valueKey = typeof config.value === 'string' ? config.value : 'value'
  const labelKey = typeof config.label === 'string' ? config.label : 'label'
  const childrenKey = typeof config.children === 'string' ? config.children : 'children'
  for (const node of nodes) {
    if (!isRecord(node)) continue
    if (
      node[valueKey] != null &&
      String(node[valueKey]) === String(value) &&
      node[labelKey] != null
    ) {
      return String(node[labelKey])
    }
    const nested = findOptionLabel(node[childrenKey], value, config)
    if (nested !== undefined) return nested
  }
}

function formatChipValue(item: FilterItem, value: unknown, locale?: string): string {
  const props = item.props
  const nodes = item.type === 'treeselect' ? props?.data : (props?.options ?? item.options)
  const config = isRecord(props?.props) ? props.props : {}
  const format = (entry: unknown): string => {
    if (Array.isArray(entry)) return entry.map(format).filter(Boolean).join(' / ')
    if (entry instanceof Date) {
      if (!Number.isFinite(entry.getTime())) return ''
      return item.type?.includes('datetime')
        ? entry.toLocaleString(locale)
        : entry.toLocaleDateString(locale)
    }
    if (isRecord(entry)) {
      const text = entry.label ?? entry.name ?? entry.value
      return text == null ? '' : format(text)
    }
    return findOptionLabel(nodes, entry, config) ?? String(entry)
  }
  const separator = item.type?.endsWith('range') ? ' – ' : ', '
  return Array.isArray(value) ? value.map(format).filter(Boolean).join(separator) : format(value)
}

// 只统计配置过且可见的字段，不把分页参数和隐藏条件计入徽章。
export function buildFilterChips(
  items: readonly FilterItem[],
  model: SearchModel,
  locale?: string
): FilterChip[] {
  const chips: FilterChip[] = []
  for (const item of items) {
    if (item.hidden) continue
    const value = model[item.key]
    if (!isActiveFilterValue(value)) continue
    chips.push({
      key: item.key,
      label: typeof item.label === 'string' && item.label ? item.label : item.key,
      displayValue: formatChipValue(item, value, locale)
    })
  }
  return chips
}

export function countActiveFilters(chips: readonly FilterChip[]): number {
  return new Set(chips.map((chip) => chip.key)).size
}

export function clearFilterField(model: SearchModel, key: string): SearchModel {
  const next = { ...model }
  delete next[key]
  return next
}

export function restoreSearchDefaults(defaults: SearchModel): SearchModel {
  return cloneFormValue(defaults)
}

const popupSelector = [
  '.el-popper',
  '.el-select-dropdown',
  '.el-dropdown-menu',
  '.el-picker-panel',
  '.el-time-panel',
  '.el-cascader__dropdown',
  '.el-date-picker',
  '.el-picker__popper',
  '.el-time-picker',
  '[role="listbox"]'
].join(',')

// Element Plus 弹层可被传送到 body，且关闭后可能仍留在 DOM 中。
export function hasOpenSearchPopup(root: Element): boolean {
  if (
    root.querySelector(
      '[aria-expanded="true"]:not(.filter-toggle), .el-select__wrapper.is-expanded'
    )
  ) {
    return true
  }
  const doc = root.ownerDocument
  return Array.from(doc.querySelectorAll<HTMLElement>(popupSelector)).some((panel) => {
    if (panel.closest('[hidden], [aria-hidden="true"]')) return false
    for (let el: HTMLElement | null = panel; el; el = el.parentElement) {
      const style = doc.defaultView?.getComputedStyle(el)
      if (style?.display === 'none' || style?.visibility === 'hidden') return false
    }
    return true
  })
}

export function shouldIgnoreSearchKey(event: KeyboardEvent, popupOpen = false): boolean {
  if (
    popupOpen ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey
  )
    return true
  const target = event.target
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false
  if (
    target.closest(
      `textarea, [contenteditable]:not([contenteditable="false"]), [role="menu"], ${popupSelector}`
    )
  ) {
    return true
  }
  return (
    event.key === 'Enter' &&
    !!target.closest('button, a[href], [role="button"], [role="slider"], select, [role="combobox"]')
  )
}
