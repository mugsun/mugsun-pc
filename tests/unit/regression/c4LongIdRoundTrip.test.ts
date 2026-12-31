import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createApp, h, type App } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import ElementPlus from 'element-plus'
import i18n from '@/locales'
import { useUserSelectSearch } from '@/hooks/core/useUserSelectSearch'
import NoticeDialog from '@/views/system/notice/modules/notice-dialog.vue'
import { withSetup } from '../helpers/withSetup'

const { select, detail } = vi.hoisted(() => ({ select: vi.fn(), detail: vi.fn() }))
vi.mock('@/api/message', () => ({ fetchUserSelect: select }))
vi.mock('@/api/system-manage', () => ({
  fetchNoticeDetail: detail,
  fetchDeptSelect: async () => [{ label: 'D', value: 7 }]
}))
vi.mock('@/hooks', () => import('@/hooks/core/useUserSelectSearch'))
vi.mock('@/components/core/forms/art-wang-editor/index.vue', () => ({ default: () => null }))

const ids = ['9007199254740993', '9007199254740992']
const options = ids.map((value, i) => ({ label: 'U' + i, value }))
let app: App | undefined

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.resetAllMocks()
})

describe('Long ID 往返', () => {
  it('只扩宽 ID，保留空值、只读数组、字符串与普通数字', () => {
    type Row = ApiIdTree<{
      id?: number | null
      ids: readonly (number | null)[]
      tenantId: string
      time: number
    }>
    expectTypeOf<Row>().toEqualTypeOf<{
      id?: ApiId | null
      ids: readonly (ApiId | null)[]
      tenantId: string
      time: number
    }>()
    expectTypeOf<ApiEntity<'SysAttach'>['createUser']>().toEqualTypeOf<ApiId | undefined>()
    expectTypeOf<ApiEntity<'SysAttach'>['fileSize']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<ApiEntity<'MessageSendDTO'>['recipientIds']>().toEqualTypeOf<ApiId[] | undefined>()
    expectTypeOf<
      NonNullable<ApiEntity<'SysNotice'>['scopeList']>[number]['scopeId']
    >().toEqualTypeOf<ApiId | undefined>()
  })

  it('补拉按字符串键去重，缓存保留相邻 ID 和不同类型的选中值', async () => {
    const setup = withSetup(() => useUserSelectSearch({ immediate: false }))
    app = setup.app
    const { ensureUsers, syncSelected, userOptions, loadUsers } = setup.result
    select.mockResolvedValueOnce([...options, { label: 'V', value: '7' }])
    await ensureUsers([...ids, ids[0], 7, '7'])
    expect(select).toHaveBeenCalledWith({ ids: [...ids, 7].join(',') })
    await ensureUsers([...ids, '7', 7])
    expect(select).toHaveBeenCalledTimes(1)
    syncSelected([...ids, 7])
    select.mockResolvedValueOnce([{ label: 'V', value: '7' }, options[0]])
    await loadUsers()
    expect(userOptions.value).toEqual([...options, { label: 'V', value: 7 }])
  })

  it('公告详情精确补拉，两名员工均回显，提交保留字符串和数字范围', async () => {
    const scopeList = [
      ...ids.map((scopeId) => ({ scopeType: 1, scopeId })),
      { scopeType: 2, scopeId: 7 }
    ]
    detail.mockResolvedValue({ id: 1, allVisible: 0, scopeList })
    select.mockImplementation(async (params?: { ids?: string }) => (params?.ids ? options : []))
    const submit = vi.fn()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/',
          component: NoticeDialog,
          props: {
            visible: true,
            type: 'edit',
            noticeData: { id: 1, title: 'A', content: 'B' },
            onSubmit: submit
          }
        }
      ]
    })
    await router.push('/')
    app = createApp({ render: () => h(RouterView) })
      .use(router)
      .use(i18n)
      .use(ElementPlus)
    app.mount(document.body.appendChild(document.createElement('div')))
    await vi.waitFor(() => {
      expect(select).toHaveBeenCalledWith({ ids: ids.join(',') })
      const selected = document.querySelectorAll('.notice-transfer .el-transfer-panel')[1]
      expect(selected?.textContent).toContain('U0')
      expect(selected?.textContent).toContain('U1')
    })
    document.querySelector<HTMLButtonElement>('.notice-dialog [data-gate-action="edit"]')!.click()
    await vi.waitFor(() =>
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ scopeList }))
    )
  })
})
