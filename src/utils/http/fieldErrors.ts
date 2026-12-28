/**
 * 服务端字段级校验错误提取与表单写回工具（P1-5）
 *
 * 兼容常见 Spring / Bean Validation / 自定义响应形态：
 * - `{ fieldErrors: { username: '已存在' } }`
 * - `{ data: { fieldErrors: { email: ['格式不正确'] } } }`
 * - `{ errors: [{ field: 'phone', message: '手机号无效' }] }`
 * - `{ errors: [{ field: 'code', defaultMessage: '不能为空' }] }`
 * - `{ violations: [{ propertyPath: 'age', message: '必须大于0' }] }`
 * - `{ errors: { name: '必填项' } }`
 *
 * @module utils/http/fieldErrors
 */

export type FieldErrorMap = Record<string, string>

export interface FormFieldItemLike {
  prop?: string | string[]
  validateState?: string
  validateMessage?: string
  $el?: HTMLElement
}

export interface ValidatableFormLike {
  fields?: FormFieldItemLike[]
  setFieldsError?: (errors: FieldErrorMap) => void
  scrollToField?: (prop: string) => void
  $el?: HTMLElement
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeMessage(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) return item.trim()
    }
  }
  return ''
}

function assignError(target: FieldErrorMap, field: unknown, rawMessage: unknown): void {
  if (typeof field !== 'string') return
  const key = field.trim()
  const message = normalizeMessage(rawMessage)
  if (!key || !message || key in target) return
  target[key] = message
}

function collectFromErrorArray(target: FieldErrorMap, list: unknown): void {
  if (!Array.isArray(list)) return
  for (const item of list) {
    if (!isRecord(item)) continue
    const field = item.field ?? item.propertyPath ?? item.name ?? item.path
    const message = item.message ?? item.defaultMessage ?? item.msg ?? item.error
    assignError(target, field, message)
  }
}

function collectFromErrorRecord(target: FieldErrorMap, record: unknown): void {
  if (!isRecord(record)) return
  for (const [key, value] of Object.entries(record)) {
    assignError(target, key, value)
  }
}

function collectFromContainer(target: FieldErrorMap, container: unknown): void {
  if (!isRecord(container)) return
  collectFromErrorRecord(target, container.fieldErrors)
  if (Array.isArray(container.errors)) {
    collectFromErrorArray(target, container.errors)
  } else if (isRecord(container.errors)) {
    collectFromErrorRecord(target, container.errors)
  }
  if (Array.isArray(container.violations)) {
    collectFromErrorArray(target, container.violations)
  }
}

/**
 * 从错误对象或响应体中提取字段级错误信息映射（field -> message）。
 * 优先使用最内层的 `data`，再补充外层字段，同名字段保留首次出现的提示。
 */
export function extractServerFieldErrors(err: unknown): FieldErrorMap {
  const result: FieldErrorMap = {}
  if (!isRecord(err)) return result

  // 1. 直接结构（R 体 / HttpError / 自定义异常）
  collectFromContainer(result, err)

  // 2. HttpError.data 或 R.data
  if (isRecord(err.data)) {
    collectFromContainer(result, err.data)
    if (isRecord(err.data.data)) {
      collectFromContainer(result, err.data.data)
    }
  }

  // 3. AxiosError.response.data（及嵌套 data）
  if (isRecord(err.response) && isRecord(err.response.data)) {
    collectFromContainer(result, err.response.data)
    if (isRecord(err.response.data.data)) {
      collectFromContainer(result, err.response.data.data)
    }
  }

  return result
}

function getFieldPropName(prop: string | string[] | undefined): string {
  if (typeof prop === 'string') return prop
  if (Array.isArray(prop)) return prop.join('.')
  return ''
}

function focusFirstErrorElement(
  formRef: ValidatableFormLike,
  matchedField: FormFieldItemLike | undefined
): void {
  const root = matchedField?.$el ?? formRef.$el?.querySelector<HTMLElement>('.is-error')
  if (!root || typeof root.querySelector !== 'function') return
  const focusable = root.querySelector<HTMLElement>(
    'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )
  focusable?.focus({ preventScroll: true })
}

/**
 * 提取服务端字段级错误并写回表单组件（支持自定义 `setFieldsError` 或 Element Plus `ElForm.fields`），
 * 同时滚动并聚焦到首个错误字段。
 *
 * @returns 提取到的字段级错误映射（无错误时返回空对象）
 */
export function applyServerFieldErrors(
  formRef: ValidatableFormLike | null | undefined,
  err: unknown
): FieldErrorMap {
  const fieldErrors = extractServerFieldErrors(err)
  const keys = Object.keys(fieldErrors)
  if (!keys.length || !formRef) return fieldErrors

  let matchedFields: FormFieldItemLike[] = []

  if (typeof formRef.setFieldsError === 'function') {
    formRef.setFieldsError(fieldErrors)
  }

  if (Array.isArray(formRef.fields)) {
    matchedFields = []
    for (const field of formRef.fields) {
      const propName = getFieldPropName(field.prop)
      if (!propName) continue
      const message = fieldErrors[propName]
      if (!message) continue
      matchedFields.push(field)
      if (typeof formRef.setFieldsError !== 'function') {
        field.validateState = 'error'
        field.validateMessage = message
      }
    }
  }

  const firstField = matchedFields[0]
  const firstProp = firstField ? getFieldPropName(firstField.prop) : keys[0]

  if (firstProp && typeof formRef.scrollToField === 'function') {
    formRef.scrollToField(firstProp)
  } else if (firstField?.$el && typeof firstField.$el.scrollIntoView === 'function') {
    firstField.$el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  focusFirstErrorElement(formRef, firstField)

  return fieldErrors
}
