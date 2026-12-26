import { afterEach, describe, expect, it } from 'vitest'
import { applyElementPlusA11yDefaults } from '@/utils/sys/a11y'

describe('Element Plus WCAG 2.1 AA 默认 ARIA 守卫', () => {
  afterEach(() => {
    document.documentElement.lang = 'zh-CN'
    document.body.innerHTML = ''
  })

  it('在中文语言下补齐 ElTable/ElPagination/ElSelect aria-label，且不把已选值误写为标签', () => {
    document.documentElement.lang = 'zh-CN'
    document.body.innerHTML = `
      <div class="el-table">
        <div class="el-table__header-wrapper">
          <label class="el-checkbox"><input class="el-checkbox__original" type="checkbox" id="cb-all" /></label>
        </div>
        <div class="el-table__body-wrapper">
          <label class="el-checkbox"><input class="el-checkbox__original" type="checkbox" id="cb-row" /></label>
          <label class="el-checkbox"><input class="el-checkbox__original" type="checkbox" id="cb-named" aria-label="保留自定义名称" /></label>
        </div>
      </div>
      <div class="el-pagination">
        <div class="el-select">
          <input class="el-select__input" type="text" id="pg-size" />
        </div>
      </div>
      <div class="el-select" aria-label="数据源选择">
        <input class="el-select__input" type="text" id="ds-select" />
      </div>
      <div class="el-select">
        <span class="el-select__placeholder">主数据源(已选值)</span>
        <input class="el-select__input" type="text" id="val-select" />
      </div>
    `

    applyElementPlusA11yDefaults(document)

    expect(document.getElementById('cb-all')?.getAttribute('aria-label')).toBe('选择全部行')
    expect(document.getElementById('cb-row')?.getAttribute('aria-label')).toBe('选择当前行')
    expect(document.getElementById('cb-named')?.getAttribute('aria-label')).toBe('保留自定义名称')
    expect(document.getElementById('pg-size')?.getAttribute('aria-label')).toBe('每页显示条数')
    expect(document.getElementById('ds-select')?.getAttribute('aria-label')).toBe('数据源选择')
    expect(document.getElementById('val-select')?.getAttribute('aria-label')).toBe('下拉选项')
  })

  it('在英文语言下输出英文默认 aria-label（符合 WCAG 3.1.2）', () => {
    document.documentElement.lang = 'en'
    document.body.innerHTML = `
      <div class="el-table">
        <div class="el-table__header-wrapper">
          <label class="el-checkbox"><input class="el-checkbox__original" type="checkbox" id="en-all" /></label>
        </div>
        <div class="el-table__body-wrapper">
          <label class="el-checkbox"><input class="el-checkbox__original" type="checkbox" id="en-row" /></label>
        </div>
      </div>
      <div class="el-pagination">
        <div class="el-select"><input class="el-select__input" type="text" id="en-pg" /></div>
      </div>
    `

    applyElementPlusA11yDefaults(document)

    expect(document.getElementById('en-all')?.getAttribute('aria-label')).toBe('Select all rows')
    expect(document.getElementById('en-row')?.getAttribute('aria-label')).toBe('Select row')
    expect(document.getElementById('en-pg')?.getAttribute('aria-label')).toBe('Items per page')
  })
})
