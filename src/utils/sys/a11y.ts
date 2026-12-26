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
      for (const n of Array.from(m.addedNodes)) {
        if (n.nodeType === 1) {
          schedule(n as Element)
        }
      }
    }
  })

  observer.observe(document.body, { childList: true, subtree: true })
}
