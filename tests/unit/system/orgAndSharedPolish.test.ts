import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'

const ROOT = resolve(__dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf-8')

/** 累加单文件 <ElTableColumn> 的 width / min-width（不含动态窄屏），用于校验 1280×800 零挤压 */
function sumTableColumnMinWidths(vueSource: string): number {
  const colRegex = /<ElTableColumn\b[^>]*>/g
  let total = 0
  let match: RegExpExecArray | null
  while ((match = colRegex.exec(vueSource))) {
    const tag = match[0]
    const w = tag.match(/\b(?:min-)?width="(\d+)"/)
    if (w) total += Number(w[1])
  }
  return total
}

describe('个人中心与组织权限模块大厂细节与系统性守卫', () => {
  it('全局样式：v-loading 遮罩激活期间以稳定 [loading-number] 隐藏底层 ElTable / ElTree 伪空态，且骨架屏不叠加空态插画', () => {
    const css = read('src/assets/styles/core/el-ui.scss')
    expect(css).toContain('[loading-number]')
    expect(css).toContain('.el-table__empty-block')
    expect(css).toContain('.el-tree__empty-block')
    expect(css).toContain('.art-table-skeleton')
  })

  it('个人中心：确认密码为空时提示 confirmPasswordRequired 而非「两次密码不一致」', () => {
    const src = read('src/views/system/user-center/index.vue')
    expect(src).toContain('pages.system.userCenter.confirmPasswordRequired')
    expect((zh.pages.system.userCenter as Record<string, string>).confirmPasswordRequired).toBe(
      '请再次输入新密码'
    )
    expect((en.pages.system.userCenter as Record<string, string>).confirmPasswordRequired).toBe(
      'Please re-enter new password'
    )
  })

  it('菜单管理：首帧 loading=true 且加载期间不渲染伪空态；弹窗开启 destroy-on-close', () => {
    const menuSrc = read('src/views/system/menu/index.vue')
    const dialogSrc = read('src/views/system/menu/modules/menu-dialog.vue')
    expect(menuSrc).toContain('const loading = ref(true)')
    expect(menuSrc).toMatch(/<template #empty>\s*<span v-if="!loading">/)
    expect(dialogSrc).toContain('destroy-on-close')
  })

  it('部门 / 数据权限 / 接口权限：1280×800 视口总列宽 <= 960px，无右侧固定列遮挡邻列', () => {
    const deptWidth = sumTableColumnMinWidths(read('src/views/system/dept/index.vue'))
    const dataScopeWidth = sumTableColumnMinWidths(read('src/views/system/data-scope/index.vue'))
    const apiScopeWidth = sumTableColumnMinWidths(read('src/views/system/api-scope/index.vue'))

    expect(deptWidth).toBeLessThanOrEqual(960)
    expect(dataScopeWidth).toBeLessThanOrEqual(960)
    expect(apiScopeWidth).toBeLessThanOrEqual(960)
  })

  it('数据权限：受控表/部门列/本人列使用独立校验提示，删除确认框带标题', () => {
    const src = read('src/views/system/data-scope/index.vue')
    expect(src).toContain('pages.system.dataScope.tableNameRequired')
    expect(src).toContain('pages.system.dataScope.deptColumnRequired')
    expect(src).toContain('pages.system.dataScope.userColumnRequired')
    expect(src).toContain('pages.system.dataScope.deleteTitle')
    expect((zh.pages.system.dataScope as Record<string, string>).tableNameRequired).toBeTruthy()
    expect((zh.pages.system.dataScope as Record<string, string>).deptColumnRequired).toBeTruthy()
    expect((zh.pages.system.dataScope as Record<string, string>).userColumnRequired).toBeTruthy()
    expect((zh.pages.system.dataScope as Record<string, string>).deleteTitle).toBeTruthy()
    expect((en.pages.system.dataScope as Record<string, string>).tableNameRequired).toBeTruthy()
    expect((en.pages.system.dataScope as Record<string, string>).deptColumnRequired).toBeTruthy()
    expect((en.pages.system.dataScope as Record<string, string>).userColumnRequired).toBeTruthy()
    expect((en.pages.system.dataScope as Record<string, string>).deleteTitle).toBeTruthy()
  })

  it('接口权限：删除确认框带明确标题，不出现无标题错位 ×', () => {
    const src = read('src/views/system/api-scope/index.vue')
    expect(src).toContain('pages.system.apiScope.deleteTitle')
    expect((zh.pages.system.apiScope as Record<string, string>).deleteTitle).toBeTruthy()
    expect((en.pages.system.apiScope as Record<string, string>).deleteTitle).toBeTruthy()
  })
})
