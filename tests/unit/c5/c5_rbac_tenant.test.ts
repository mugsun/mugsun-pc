import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computed, createApp, h, nextTick, reactive, ref, watch, type App } from 'vue'
import { createI18n } from 'vue-i18n'
import ElementPlus, { ElMessageBox } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import RolePermissionDialog from '@/views/system/role/modules/role-permission-dialog.vue'
import TenantDialog from '@/views/system/tenant/modules/tenant-dialog.vue'
import {
  checkedGrantTree,
  diffGrants,
  diffDataScope,
  visibleGrantIds
} from '@/views/system/role/modules/roleGrantDiff'
import {
  auditPermissions,
  filterMenuTree,
  parentBreadcrumb
} from '@/views/system/menu/modules/menuWorkbenchUtils'
import {
  connectionLabel,
  expiryHealth,
  packageImpact,
  quotaHealth,
  targetSummary
} from '@/views/system/tenant/modules/tenantHealthUtils'
import {
  isProfileDirty,
  passwordPolicy,
  securitySummary
} from '@/views/system/user-center/passwordPolicy'

const api = vi.hoisted(() => ({
  fetchMenuTree: vi.fn(),
  fetchRoleMenuIds: vi.fn(),
  grantRole: vi.fn()
}))
vi.mock('@/api/system-manage', () => ({ fetchMenuTree: api.fetchMenuTree }))
vi.mock('@/api/role', () => ({ fetchRoleMenuIds: api.fetchRoleMenuIds, grantRole: api.grantRole }))
vi.mock('@/hooks/core/useFormDirtyGuard', () => ({
  useFormDirtyGuard: () => ({ markClean: vi.fn(), beforeClose: (close: () => void) => close() })
}))

const tree = [
  {
    id: 'm1',
    menuName: 'Root',
    menuType: 'M',
    children: [
      {
        id: 'm2',
        menuName: 'Users',
        menuType: 'C',
        path: '/people',
        children: [
          { id: 'b1', menuName: 'Write', menuType: 'F', perms: 'sys:user:add' },
          { id: 'b2', menuName: 'Read', menuType: 2, permission: 'p2' }
        ]
      }
    ]
  },
  { id: 'm3', menuName: 'Other', menuType: 'C' }
]

describe('role grant review', () => {
  it('fails closed on missing or duplicate keys, including nested numeric aliases', () => {
    expect(checkedGrantTree(tree)).toBe(tree)
    expect(() => checkedGrantTree([{ id: 'm1', children: [{}] }])).toThrow()
    expect(() => checkedGrantTree([{ id: 1, children: [{ id: '1' }] }])).toThrow()
    expect(() => checkedGrantTree([{ id: ' ' }])).toThrow()
    expect(checkedGrantTree([{ id: 0 }])).toEqual([{ id: 0 }])
  })

  it('distinguishes unchanged custom grants, new grants and withdrawals', () => {
    const before = { dataScope: 5, deptIds: [1, 2] }
    expect(diffDataScope(before, { dataScope: 5, deptIds: [2, '1', '1'] }).changed).toBe(false)
    expect(diffDataScope(before, { dataScope: 5, deptIds: [1, 2, 3] }).highRisk).toBe(false)
    expect(diffDataScope(before, { dataScope: 4, deptIds: [1, 2] }).removed).toEqual(['1', '2'])
    expect(diffGrants(tree, ['m1', 'b2'], ['b2', 'm1']).removed.total).toBe(0)
  })
  it('normalizes mixed IDs, preserves labels and groups both directions', () => {
    const nodes = [
      ...tree,
      { id: 1, menuName: 'Data', menuType: 'D' },
      { id: 2, menuName: 'API', menuType: 'API', authMark: 'p3' }
    ]
    const diff = diffGrants(nodes, ['m1', 'b1', 1, 'b1'], ['m1', '2', 2, 'm3', 'b2'])
    expect(diff.added.total).toBe(3)
    expect(diff.added.counts).toEqual({ menu: 1, button: 1, api: 1, scope: 0 })
    expect(diff.added.nodes[0]).toMatchObject({ id: '2', code: 'p3', category: 'api' })
    expect(diff.removed.nodes.map((item) => item.menuName)).toEqual(['Write', 'Data'])
    expect(diff.removed.counts.scope).toBe(1)
    expect(diff.highRisk).toBe(true)
    expect(diffGrants(nodes, [1], ['1', 2]).highRisk).toBe(false)
  })

  it('combines text and checked filters without including unrelated siblings', () => {
    expect(visibleGrantIds(tree, 'Write')).toEqual(new Set(['m1', 'm2', 'b1']))
    expect(visibleGrantIds(tree, ' SYS:User:ADD ')).toEqual(visibleGrantIds(tree, '', ['b1']))
    expect(visibleGrantIds(tree, 'write', ['b2']).size).toBe(0)
    expect(visibleGrantIds(tree, '', []).size).toBe(0)
  })

  it('ignores stale department picks outside custom scope and flags real scope changes', () => {
    const before = { dataScope: 5, deptIds: [1, 2] }
    expect(diffDataScope(before, { dataScope: 5, deptIds: ['2', 3] })).toMatchObject({
      added: ['3'],
      removed: ['1'],
      highRisk: true
    })
    expect(diffDataScope(before, { dataScope: 1, deptIds: [1] })).toMatchObject({
      expandedToAll: true,
      removed: ['1', '2'],
      highRisk: true
    })
    expect(diffDataScope({ dataScope: 2 }, { dataScope: 2, deptIds: [1] }).changed).toBe(false)
    expect(diffDataScope({ dataScope: 4 }, { dataScope: 1 }).highRisk).toBe(true)
  })
})

describe('role permission dialog', () => {
  let app: App | undefined
  const flush = async () => {
    for (let i = 0; i < 10; i++) await nextTick()
  }
  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const result = document.body.querySelector<T>(selector)
    if (!result) throw new Error('Missing ' + selector)
    return result
  }
  const node = (name: string) => {
    const label = [...document.body.querySelectorAll('.el-tree-node__label')].find(
      (el) => el.textContent?.trim() === name
    )
    const row = label?.closest<HTMLElement>('.el-tree-node')
    if (!row) throw new Error('Missing ' + name)
    return row
  }
  const hidden = (name: string) =>
    node(name).classList.contains('is-hidden') || node(name).style.display === 'none'

  afterEach(() => {
    app?.unmount()
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('filters real tree rows, reviews exact changes and cancels or confirms partial revocation', async () => {
    api.fetchMenuTree.mockResolvedValue(structuredClone(tree))
    api.fetchRoleMenuIds.mockResolvedValue(['m1', 'm2', 'b1', 'b2'])
    api.grantRole.mockResolvedValue(undefined)
    const visible = ref(false)
    const host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () =>
        h(RolePermissionDialog, {
          visible: visible.value,
          'onUpdate:visible': (v: boolean) => {
            visible.value = v
          },
          roleData: { id: 'r1', roleName: 'R1' }
        })
    })
    app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'zh', messages: { zh, en } }))
    app.mount(host)
    visible.value = true
    await flush()
    const panel = get('[data-testid="role-perm-diff-panel"]')
    expect(panel.textContent).toContain('+ 新增 0')
    const input = get<HTMLInputElement>('.perm-tree-filter input')
    const search = async (term: string) => {
      input.value = term
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await flush()
    }
    await search('sys:user:add')
    expect(hidden('Write')).toBe(false)
    expect(hidden('Users')).toBe(false)
    expect(hidden('Read')).toBe(true)
    await search('')
    const toggle = get('[data-testid="role-selected-only"]')
    toggle.click()
    await flush()
    expect(hidden('Other')).toBe(true)
    expect(hidden('Read')).toBe(false)
    toggle.click()
    await flush()
    expect(hidden('Other')).toBe(false)
    node('Other').querySelector<HTMLInputElement>('input.el-checkbox__original')!.click()
    node('Write').querySelector<HTMLInputElement>('input.el-checkbox__original')!.click()
    await flush()
    expect(panel.textContent).toContain('+ 新增 1')
    expect(panel.textContent).toContain('− 移除 1')
    expect(panel.textContent).toContain('sys:user:add')
    expect(panel.textContent).toContain('Other')
    expect(get('[data-testid="role-perm-risk"]').textContent).toContain('收回 1')
    const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel')
    const save = get('.el-dialog__footer .el-button--primary')
    save.click()
    await flush()
    expect(confirm.mock.calls[0][0]).toContain('R1')
    expect(confirm.mock.calls[0][0]).toContain('收回 1')
    expect(api.grantRole).not.toHaveBeenCalled()
    expect(visible.value).toBe(true)
    expect(panel.textContent).toContain('− 移除 1')
    expect(node('Write').classList.contains('is-checked')).toBe(false)
    confirm.mockResolvedValueOnce('confirm')
    save.click()
    await flush()
    expect(api.grantRole).toHaveBeenCalledTimes(1)
    expect(api.grantRole.mock.calls[0][0]).toBe('r1')
    expect(new Set(api.grantRole.mock.calls[0][1])).toEqual(new Set(['m1', 'm2', 'b2', 'm3']))
  })
})

describe('menu workbench', () => {
  it('falls back to permission aliases, retaining unmatched ancestors only as context', () => {
    const nodes = [
      {
        id: 1,
        menuName: 'Top',
        children: [
          { id: 2, menuType: 'F', perms: ' ', permission: ' ', authMark: 'p1' },
          { id: 3, menuType: 'B', permission: 'p1' }
        ]
      }
    ]
    const audit = auditPermissions(nodes)
    expect(audit.missing.size).toBe(0)
    expect(audit.duplicateIds).toEqual(new Set(['2', '3']))
    expect(filterMenuTree(nodes, ' p1 ', audit.issues).count).toBe(2)
    expect(filterMenuTree(nodes, 'Top', audit.issues).nodes).toHaveLength(0)
    expect(parentBreadcrumb(nodes, '1', 'Root')).toEqual(['Root', 'Top'])
    expect(parentBreadcrumb(nodes, 'm4', 'Root')).toEqual(['Root', 'm4'])
  })
  it.each(['write', 'SYS:user:add', '/people'])('retains the complete path for %s', (term) => {
    const { nodes, count } = filterMenuTree(tree, term)
    expect(count).toBe(1)
    expect(nodes.map((node) => node.id)).toEqual(['m1'])
    expect(nodes[0].children?.[0].id).toBe('m2')
    if (term !== '/people') expect(nodes[0].children?.[0].children).toHaveLength(1)
  })

  it('audits trimmed codes across branches and isolates button gaps', () => {
    const nodes = [
      ...tree,
      { id: 'b3', menuType: 'B', perms: ' p2 ' },
      { id: 'b4', menuType: 'F', perms: ' ' },
      { id: 'b5', menuType: 2 }
    ]
    const audit = auditPermissions(nodes)
    expect(audit.duplicates.get('p2')).toEqual(new Set(['b2', 'b3']))
    expect(audit.missing).toEqual(new Set(['b4', 'b5']))
    expect(filterMenuTree(nodes, '', audit.issues).count).toBe(4)
    expect(filterMenuTree(nodes, 'read', audit.issues).count).toBe(1)
    expect(filterMenuTree(nodes, 'write', audit.issues).count).toBe(0)
    expect(tree[0].children?.[0].children).toHaveLength(2)
  })

  it('resolves the selected parent including root', () => {
    expect(parentBreadcrumb(tree, 'm2', 'Top')).toEqual(['Top', 'Root', 'Users'])
    expect(parentBreadcrumb(tree, 0, 'Top')).toEqual(['Top'])
  })
})

describe('tenant health and impact', () => {
  it('does not round near-limit percentages into a higher alert level', () => {
    expect(quotaHealth({ accountCount: 1000, userCount: 799 }).status).toBe('normal')
    expect(quotaHealth({ accountCount: 1000, userCount: 949 }).status).toBe('warning')
    expect(quotaHealth({ accountCount: 100, usedAccountCount: '29' }).percent).toBe(29)
    expect(quotaHealth({ accountCount: 5, usedAccountCount: 0, userCount: 4 }).percent).toBe(0)
    expect(quotaHealth({ accountCount: 5, usedAccountCount: -1, userCount: 4 }).percent).toBe(80)
    expect(quotaHealth({ accountCount: null, userCount: 2 }).status).toBe('unlimited')
  })

  it('treats invalid dates separately from unbounded service and supports millisecond timestamps', () => {
    const now = Date.UTC(2026, 0, 1)
    expect(expiryHealth(' ', now).status).toBe('never')
    expect(expiryHealth('invalid', now).status).toBe('unknown')
    expect(expiryHealth(String(now), new Date(now))).toEqual({ status: 'expired', days: 0 })
    expect(expiryHealth(new Date(now - 1), now)).toEqual({ status: 'expired', days: 1 })
  })

  it('omits credentials, connection parameters and stale schema names from review', () => {
    const auth = ['u1', 'p1'].join(':')
    const dsUrl = `jdbc:mysql://${auth}@127.0.0.1:3306/ds1?x=1`
    const target = { tenantCode: 't1', dsUrl, schemaName: 's1' }
    expect(targetSummary(target, 'off')).toBe('t1 — mysql · 127.0.0.1:3306/ds1 — off')
    expect(targetSummary({ ...target, isolationType: 2 }, 'off')).toContain('s1')
    expect(connectionLabel('jdbc:sqlserver://localhost;user=u1')).toBe('')
    expect(targetSummary({ tenantName: 'T1', tenantCode: 't1' }, 'on → off')).toBe(
      'T1 · t1 — on → off'
    )
  })
  it('handles quota thresholds, optional counts and unavailable measurements', () => {
    expect(quotaHealth({ accountCount: -1 }).status).toBe('unlimited')
    expect(quotaHealth({ accountCount: '' }).status).toBe('unlimited')
    expect(quotaHealth({ accountCount: 10 }).percent).toBeNull()
    expect(quotaHealth({ accountCount: 10, userCount: 7 })).toMatchObject({
      percent: 70,
      status: 'normal'
    })
    expect(quotaHealth({ accountCount: 10, currentAccountCount: 8 }).status).toBe('warning')
    expect(quotaHealth({ accountCount: 20, usedAccountCount: 19 })).toMatchObject({
      percent: 95,
      status: 'danger'
    })
    expect(quotaHealth({ accountCount: 0, userCount: 0 }).status).toBe('danger')
    expect(quotaHealth({ accountCount: 2, userCount: 3 }).percent).toBe(100)
  })

  it('distinguishes expiry boundaries using a fixed clock', () => {
    const now = Date.UTC(2026, 0, 1)
    const day = 86_400_000
    expect(expiryHealth(null, now).status).toBe('never')
    expect(expiryHealth(now + day * 7 + 1, now).status).toBe('normal')
    expect(expiryHealth(now + day * 7, now)).toEqual({ status: 'expiring', days: 7 })
    expect(expiryHealth(now - day * 2, now)).toEqual({ status: 'expired', days: 2 })
    expect(expiryHealth(now + 1, now).days).toBe(1)
  })

  it('compares distinct module keys, including keys missing from current routes', () => {
    const routes = [{ value: 'm1', label: 'Root', children: [{ value: 'm2', label: 'Users' }] }]
    expect(packageImpact(['m1', 'm3'], ['m1', 'm2', 'm2'], routes)).toEqual({
      added: [{ key: 'm2', label: 'Users' }],
      removed: [{ key: 'm3', label: 'm3' }]
    })
  })

  it('identifies the tenant and endpoint without connection parameters', () => {
    const dsUrl = 'jdbc:postgresql://localhost:5432/ds1?p=1'
    expect(targetSummary({ tenantCode: 't1', tenantName: 'T1', dsUrl }, 'switch')).toBe(
      'T1 · t1 — postgresql · localhost:5432/ds1 — switch'
    )
    expect(connectionLabel('ds1')).toBe('')
  })
})

describe('tenant submit re-entry guards', () => {
  it('locks TenantDialog before async validation resolves', async () => {
    let resolveValidation!: (valid: boolean) => void
    const validation = new Promise<boolean>((resolve) => {
      resolveValidation = resolve
    })
    const submitted = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('reactive', reactive)
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('watch', watch)
    const app = createApp(TenantDialog, {
      visible: true,
      packages: [],
      onSubmit: submitted
    })
    app.use(ElementPlus).use(createI18n({ legacy: false, locale: 'en', messages: { zh, en } }))
    const instance = app.mount(host)
    const setup = (
      instance.$ as unknown as {
        setupState: {
          formRef: { validate: () => Promise<boolean> } | undefined
          handleSubmit: () => Promise<void>
        }
      }
    ).setupState
    setup.formRef = { validate: () => validation }
    const first = setup.handleSubmit()
    const second = setup.handleSubmit()
    resolveValidation(true)
    await Promise.all([first, second])
    expect(submitted).toHaveBeenCalledTimes(1)
    app.unmount()
    host.remove()
    vi.unstubAllGlobals()
  })

  it('keeps the page-level locks ahead of async validation', () => {
    const parent = readFileSync(
      resolve(__dirname, '../../..', 'src/views/system/tenant/index.vue'),
      'utf8'
    )
    expect(parent).toMatch(
      /const handleSubmit[\s\S]*?if \(dialogSaving\.value\) return[\s\S]*?dialogSaving\.value = true/
    )
    for (const file of [
      'src/views/system/tenant-package/index.vue',
      'src/views/system/tenant-datasource/index.vue'
    ]) {
      const source = readFileSync(resolve(__dirname, '../../..', file), 'utf8')
      expect(source).toMatch(
        /if \([^\n]*dialogSaving\.value\)[\s\S]*?dialogSaving\.value = true[\s\S]*?const valid = await formRef\.value\.validate\(\)/
      )
    }
  })
})

describe('account security', () => {
  it('keeps empty, whitespace and single-class passwords out of high strength levels', () => {
    expect(passwordPolicy('').score).toBe(0)
    expect(passwordPolicy('        ').checks.special).toBe(false)
    expect(passwordPolicy('aaaaaaaa').level).toBe('weak')
    expect(passwordPolicy('Abcd1234 ').checks.special).toBe(false)
    expect(securitySummary({ status: 0, phone: 'p1', email: 'e1' }).level).toBe('attention')
    expect(securitySummary({}).suggestions).toEqual(['unique', 'bindPhone', 'bindEmail'])
    expect(isProfileDirty({ nickname: 'u1' }, { nickname: '' })).toBe(true)
  })
  it('uses the same character categories for whitespace boundaries', () => {
    const spaced = passwordPolicy('abcd1234 ')
    const symbolic = passwordPolicy('abcd1234!')
    expect(spaced.checks.special).toBe(false)
    expect(spaced.kindCount).toBe(2)
    expect(symbolic.checks.special).toBe(true)
    expect(symbolic.kindCount).toBe(3)
  })
  it.each([
    ['a1', 'weak'],
    ['Ab1!', 'fair'],
    ['Abcd1234', 'strong'],
    ['Abcd1234!', 'very-strong']
  ])('grades %s', (password, level) => {
    const result = passwordPolicy(password)
    expect(result.level).toBe(level)
    expect(result.score).toBeGreaterThanOrEqual(0)
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.score).toBe(passwordPolicy(password, password).score)
  })

  it('checks all six criteria independently', () => {
    expect(passwordPolicy('', '').checks.matches).toBe(false)
    expect(passwordPolicy('a1', 'a2').checks).toEqual({
      length: false,
      lowercase: true,
      digit: true,
      uppercase: false,
      special: false,
      matches: false
    })
    expect(Object.values(passwordPolicy('Abcd1234!', 'Abcd1234!').checks)).toEqual(
      Array(6).fill(true)
    )
  })

  it('evaluates only editable fields and reports account-specific recommendations', () => {
    expect(isProfileDirty({ nickname: 'u1', id: 1 }, { nickname: 'u1' })).toBe(false)
    expect(isProfileDirty({ nickname: 'u1' }, { nickname: 'u2' })).toBe(true)
    expect(securitySummary({ phone: 'p1', email: ' ', status: 1 })).toMatchObject({
      bound: 1,
      level: 'partial',
      status: 'active',
      suggestions: ['unique', 'bindEmail']
    })
    expect(securitySummary({ phone: 'p1', email: 'e1' }).level).toBe('complete')
    expect(securitySummary({ phone: 'p1', email: 'e1', needChangePassword: true }).level).toBe(
      'attention'
    )
  })
})
