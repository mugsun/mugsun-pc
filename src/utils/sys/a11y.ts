/**
 * 全局无障碍（WCAG 2.1 AA）默认 ARIA 标签守卫
 *
 * Element Plus 的表格多选列（type="selection"）和分页页大小选择器默认渲染不带
 * aria-label 的原生 <input>，导致读屏器无法识别且触发 axe-core Critical [label] 违例。
 * 这里用 requestAnimationFrame 节流 + 仅扫描新增子树，在缺失可访问名称时按当前
 * <html lang> 自动补齐中英文默认 aria-label，不覆盖业务组件已显式传入的标签。
 */

function isEnglishLocale(): boolean {
  if (typeof document === 'undefined') return false
  return (document.documentElement.lang || '').toLowerCase().startsWith('en')
}

function getDefaultLabels() {
  if (isEnglishLocale()) {
    return {
      selectAll: 'Select all rows',
      selectRow: 'Select row',
      pageSize: 'Items per page',
      selectOption: 'Select option'
    }
  }
  return {
    selectAll: '选择全部行',
    selectRow: '选择当前行',
    pageSize: '每页显示条数',
    selectOption: '下拉选项'
  }
}

function hasAccessibleName(el: HTMLElement): boolean {
  if (el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')?.trim()) {
    return true
  }
  if (el.getAttribute('title')?.trim()) return true
  const id = el.getAttribute('id')
  if (id && typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    const labelText = document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent?.trim()
    if (labelText) return true
  }
  const parentLabel = el.closest('label')
  if (parentLabel && (parentLabel.textContent || '').trim().length > 0) {
    return true
  }
  return false
}

const FORM_ERROR_CONTROL_SELECTOR =
  'input:not([type="hidden"]), textarea, select, [role="combobox"], [role="spinbutton"], [contenteditable="true"]'
const AUTO_ERROR_ID_PREFIX = 'art-form-error-'

let autoErrorIdSeq = 0
const errorElementIds = new WeakMap<Element, string>()
const managedInvalidControls = new WeakSet<HTMLElement>()
const managedErrorIdByControl = new WeakMap<HTMLElement, string>()

function getOrAssignErrorId(errorEl: Element, primaryControl: HTMLElement | null): string {
  const existingId = errorEl.getAttribute('id')?.trim()
  if (existingId) {
    errorElementIds.set(errorEl, existingId)
    return existingId
  }

  const cachedId = errorElementIds.get(errorEl)
  if (cachedId) {
    errorEl.setAttribute('id', cachedId)
    return cachedId
  }

  let candidate = ''
  const controlId = primaryControl?.getAttribute('id')?.trim()
  if (controlId) {
    const derived = `${controlId}-error`
    const occupied = document.getElementById(derived)
    if (!occupied || occupied === errorEl) {
      candidate = derived
    }
  }
  while (!candidate) {
    const next = `${AUTO_ERROR_ID_PREFIX}${++autoErrorIdSeq}`
    if (!document.getElementById(next)) {
      candidate = next
    }
  }

  errorEl.setAttribute('id', candidate)
  errorElementIds.set(errorEl, candidate)
  return candidate
}

function updateDescribedBy(el: HTMLElement, addId: string | null, removeId: string | null): void {
  const raw = el.getAttribute('aria-describedby') || ''
  const tokens = raw.split(/\s+/).filter(Boolean)
  const next = removeId ? tokens.filter((t) => t !== removeId) : [...tokens]

  if (addId && !next.includes(addId)) {
    next.push(addId)
  }

  const nextValue = next.join(' ')
  if (!nextValue) {
    if (el.hasAttribute('aria-describedby')) {
      el.removeAttribute('aria-describedby')
    }
  } else if (nextValue !== raw.trim()) {
    el.setAttribute('aria-describedby', nextValue)
  }
}

function syncSingleFormItemErrorAria(formItem: Element): void {
  const controls = Array.from(
    formItem.querySelectorAll<HTMLElement>(FORM_ERROR_CONTROL_SELECTOR)
  ).filter((ctrl) => ctrl.closest('.el-form-item') === formItem)

  if (!controls.length) return

  const isError = formItem.classList.contains('is-error')
  if (!isError) {
    for (const control of controls) {
      if (managedInvalidControls.has(control)) {
        if (control.getAttribute('aria-invalid') === 'true') {
          control.removeAttribute('aria-invalid')
        }
        managedInvalidControls.delete(control)
      }
      const prevErrorId = managedErrorIdByControl.get(control)
      if (prevErrorId) {
        updateDescribedBy(control, null, prevErrorId)
        managedErrorIdByControl.delete(control)
      }
    }
    return
  }

  const errorEl =
    Array.from(formItem.querySelectorAll('.el-form-item__error')).find(
      (el) => el.closest('.el-form-item') === formItem
    ) || null

  const errorId = errorEl ? getOrAssignErrorId(errorEl, controls[0]) : null

  for (const control of controls) {
    if (control.getAttribute('aria-invalid') !== 'true') {
      control.setAttribute('aria-invalid', 'true')
      managedInvalidControls.add(control)
    }

    const prevErrorId = managedErrorIdByControl.get(control) || null
    if (errorId) {
      updateDescribedBy(
        control,
        errorId,
        prevErrorId && prevErrorId !== errorId ? prevErrorId : null
      )
      managedErrorIdByControl.set(control, errorId)
    } else if (prevErrorId) {
      updateDescribedBy(control, null, prevErrorId)
      managedErrorIdByControl.delete(control)
    }
  }
}

function syncFormErrorAria(root: ParentNode): void {
  const items = new Set<Element>()
  if (root instanceof Element) {
    if (root.classList.contains('el-form-item')) {
      items.add(root)
    } else {
      const ancestor = root.closest('.el-form-item')
      if (ancestor) items.add(ancestor)
    }
  }
  root.querySelectorAll('.el-form-item').forEach((item) => items.add(item))
  for (const item of items) {
    syncSingleFormItemErrorAria(item)
  }
}

export function applyElementPlusA11yDefaults(root: ParentNode = document): void {
  const labels = getDefaultLabels()

  // 1) ElTable 全选 / 行选复选框
  root
    .querySelectorAll<HTMLInputElement>('.el-table input.el-checkbox__original')
    .forEach((input) => {
      if (hasAccessibleName(input)) return
      const inHeader = Boolean(input.closest('.el-table__header-wrapper, thead'))
      input.setAttribute('aria-label', inHeader ? labels.selectAll : labels.selectRow)
    })

  // 2) ElPagination 页大小下拉框与 ElSelect 内部 combobox input（严禁读取当前选中值作为 aria-label）
  root.querySelectorAll<HTMLInputElement>('.el-select input.el-select__input').forEach((input) => {
    if (hasAccessibleName(input)) return
    if (input.closest('.el-pagination')) {
      input.setAttribute('aria-label', labels.pageSize)
      return
    }
    const selectRoot = input.closest('.el-select')
    const rootLabel =
      selectRoot?.getAttribute('aria-label')?.trim() || input.getAttribute('placeholder')?.trim()
    input.setAttribute('aria-label', rootLabel || labels.selectOption)
  })

  // 3) ElFormItem 校验错误关联 aria-invalid 与 aria-describedby
  syncFormErrorAria(root)
}

function containsFormErrorNode(node: Node): boolean {
  if (node.nodeType !== 1) return false
  const el = node as Element
  return (
    el.classList.contains('el-form-item__error') ||
    Boolean(el.querySelector('.el-form-item__error'))
  )
}

let observerInstalled = false

export function installElementPlusA11yObserver(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || observerInstalled) return
  observerInstalled = true

  const pendingRoots = new Set<Element>()
  let rafId = 0

  const flush = () => {
    rafId = 0
    if (pendingRoots.size > 32) {
      pendingRoots.clear()
      applyElementPlusA11yDefaults(document)
      return
    }
    for (const node of pendingRoots) {
      if (node.isConnected) {
        applyElementPlusA11yDefaults(node)
      }
    }
    pendingRoots.clear()
  }

  const schedule = (el: Element) => {
    pendingRoots.add(el)
    if (!rafId) {
      rafId = window.requestAnimationFrame(flush)
    }
  }

  applyElementPlusA11yDefaults(document)

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') {
        const target = m.target
        if (target.nodeType === 1 && (target as Element).classList.contains('el-form-item')) {
          schedule(target as Element)
        }
        continue
      }
      for (const n of Array.from(m.addedNodes)) {
        if (n.nodeType === 1) {
          schedule(n as Element)
        }
      }
      if (
        m.removedNodes.length > 0 &&
        m.target.nodeType === 1 &&
        Array.from(m.removedNodes).some(containsFormErrorNode)
      ) {
        schedule(m.target as Element)
      }
    }
  })

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class']
  })
}
