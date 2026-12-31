import { toRaw } from 'vue'

/** Clone form/session values without losing Date instances or nested references. */
export function cloneFormValue<T>(value: T): T {
  const seen = new WeakMap<object, unknown>()

  const clone = (source: unknown): unknown => {
    if (source === null || typeof source !== 'object') return source

    const raw = toRaw(source)
    if (raw instanceof Date) return new Date(raw.getTime())
    if (raw instanceof RegExp) return new RegExp(raw.source, raw.flags)

    const cached = seen.get(raw)
    if (cached) return cached

    if (Array.isArray(raw)) {
      const result: unknown[] = []
      seen.set(raw, result)
      raw.forEach((item) => result.push(clone(item)))
      return result
    }

    if (raw instanceof Map) {
      const result = new Map<unknown, unknown>()
      seen.set(raw, result)
      raw.forEach((item, key) => result.set(clone(key), clone(item)))
      return result
    }

    if (raw instanceof Set) {
      const result = new Set<unknown>()
      seen.set(raw, result)
      raw.forEach((item) => result.add(clone(item)))
      return result
    }

    const result = Object.create(Object.getPrototypeOf(raw)) as Record<string, unknown>
    seen.set(raw, result)
    Object.keys(raw).forEach((key) => {
      result[key] = clone((raw as Record<string, unknown>)[key])
    })
    return result
  }

  return clone(value) as T
}
