import { h, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import { useTable } from '@/hooks/core/useTable'
import { hasPerm } from '@/utils/permission'
import { fmtTrackTimeAuto } from '../../shared/useTrackApp'
import { useIntervalFn } from '@vueuse/core'
import { ElMessage, ElMessageBox, ElSwitch, ElTooltip } from 'element-plus'
import {
  fetchRemoveTrackVisualRule,
  fetchSaveTrackVisualRule,
  fetchTrackVisualConfirm,
  fetchTrackVisualDiscard,
  fetchTrackVisualDrafts,
  fetchTrackVisualRulePage,
  fetchTrackVisualToken,
  type TrackVisualDraft
} from '@/api/track'
import { useEnabledTag, adaptTrackPage } from './trackTable'

type Rule = ApiRow<'TrackVisualRule'>
type Draft = TrackVisualDraft & { createTime?: string | number }

export function useVisualRules(tab: Ref<string>, appKey: Ref<string>) {
  const { t } = useI18n()
  const enabledTag = useEnabledTag()
  // ===== 圈选规则 tab：进入圈选 → 令牌内 3s 轮询草稿 → 确认/丢弃；规则表 CRUD =====
  // 与后端 CUSTOM_EVENT_NAME 同正则（$ 前缀必拒，最长 64 位）
  const EVENT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/
  const vrStatus = ref<number | ''>('')
  const vrDialogVisible = ref(false)
  const currentRule = ref<ApiEntity<'TrackVisualRule'>>({})

  /** 圈选令牌（仅组件内存：刷新即失效，与 Redis 短时令牌语义一致，草稿条文案已注明） */
  const visualToken = ref('')
  /** 令牌到期时刻（epoch ms）：到期/手动结束即停轮询并清草稿条 */
  const visualExpireAt = ref(0)
  const visualRemainMin = ref(0)
  const visualDrafts = ref<Draft[]>([])

  const syncRemainMin = (): void => {
    visualRemainMin.value = Math.max(0, Math.ceil((visualExpireAt.value - Date.now()) / 60000))
  }

  const pollDrafts = async (): Promise<void> => {
    if (!visualToken.value) return
    if (Date.now() >= visualExpireAt.value) {
      endVisual()
      ElMessage.info(t('pages.track.app.tokenExpired'))
      return
    }
    syncRemainMin()
    try {
      const token = visualToken.value
      const drafts = await fetchTrackVisualDrafts({ token })
      if (token === visualToken.value) visualDrafts.value = drafts ?? []
    } catch {
      /* 轮询失败静默（showErrorMessage 已关），下一周期重试 */
    }
  }

  const { pause: pauseDraftPoll, resume: resumeDraftPoll } = useIntervalFn(pollDrafts, 3000, {
    immediate: false
  })

  const enterVisual = async (): Promise<void> => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.app.selectAppFirst'))
      return
    }
    let targetUrl: string
    try {
      const { value } = await ElMessageBox.prompt(
        t('pages.track.app.visualPromptMsg'),
        t('pages.track.app.enterVisual'),
        {
          confirmButtonText: t('pages.track.app.enter'),
          cancelButtonText: t('common.cancel'),
          inputValue: window.location.origin,
          inputPattern: /^https?:\/\/.+/,
          inputErrorMessage: t('pages.track.app.invalidUrl')
        }
      )
      targetUrl = value
    } catch {
      return // 用户取消
    }
    const requestedApp = appKey.value
    const resp = await fetchTrackVisualToken({ appKey: requestedApp, targetUrl })
    if (!resp?.token || requestedApp !== appKey.value) return
    window.open(resp.url, '_blank', 'noopener,noreferrer')
    visualToken.value = resp.token
    visualExpireAt.value = Date.now() + (resp.expireSeconds ?? 1800) * 1000
    visualDrafts.value = []
    syncRemainMin()
    pollDrafts()
    resumeDraftPoll()
  }

  /** 结束圈选（手动按钮或到期）：停轮询 + 清草稿条 */
  const endVisual = (): void => {
    pauseDraftPoll()
    visualToken.value = ''
    visualExpireAt.value = 0
    visualDrafts.value = []
  }

  const confirmDraft = async (draft: Draft): Promise<void> => {
    let eventName: string
    try {
      const { value } = await ElMessageBox.prompt(
        t('pages.track.app.confirmDraftMsg'),
        t('pages.track.app.confirmDraftTitle'),
        {
          confirmButtonText: t('pages.track.app.confirmDraft'),
          cancelButtonText: t('common.cancel'),
          inputValue: draft.eventName,
          inputValidator: (v: string) => {
            if (!EVENT_NAME_PATTERN.test(v ?? '')) {
              ElMessage.error(t('pages.track.app.eventNameInvalid'))
              return false
            }
            return true
          }
        }
      )
      eventName = value
    } catch {
      return // 用户取消
    }
    try {
      await fetchTrackVisualConfirm({ token: visualToken.value, draftId: draft.draftId, eventName })
    } catch {
      return
    }
    visualDrafts.value = visualDrafts.value.filter((d) => d.draftId !== draft.draftId)
    await refreshVisualRules()
  }

  const discardDraft = async (draft: Draft): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        t('pages.track.app.discardConfirm', {
          name: draft.eventName || t('pages.track.app.unnamed')
        }),
        t('pages.track.app.discardConfirmTitle'),
        {
          type: 'warning',
          confirmButtonText: t('pages.track.app.discardDraft'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    try {
      await fetchTrackVisualDiscard({ token: visualToken.value, draftId: draft.draftId })
    } catch {
      return
    }
    visualDrafts.value = visualDrafts.value.filter((d) => d.draftId !== draft.draftId)
  }

  const {
    columns: vrColumns,
    data: vrData,
    loading: vrLoading,
    pagination: vrPagination,
    handleSizeChange: handleVrSizeChange,
    handleCurrentChange: handleVrCurrentChange,
    fetchData: fetchVisualRules,
    refreshData: refreshVisualRules,
    replaceSearchParams: replaceVrParams
  } = useTable({
    core: {
      apiFn: fetchTrackVisualRulePage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等切到该 tab 且 appKey 就绪后手动触发
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 54, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'eventName',
          label: t('pages.track.shared.eventName'),
          minWidth: 120,
          fixed: 'left',
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'selector',
          label: t('pages.track.app.selector'),
          minWidth: 150,
          showOverflowTooltip: false,
          // 代码体 + 省略 + 悬浮全量；样式走 :deep()（formatter 产物不带本页 scopeId）
          formatter: (row: Rule) =>
            h(
              ElTooltip,
              { content: row.selector, placement: 'top' },
              {
                default: () =>
                  h('span', { class: 'track-visual-selector-cell' }, row.selector ?? '')
              }
            )
        },
        {
          prop: 'routePath',
          label: t('pages.track.app.route'),
          minWidth: 120,
          className: 'font-mono-code',
          showOverflowTooltip: true,
          formatter: (row: Rule) => row.routePath || t('pages.track.app.allSite')
        },
        {
          prop: 'matchText',
          label: t('pages.track.app.matchText'),
          minWidth: 92,
          showOverflowTooltip: true,
          formatter: (row: Rule) => row.matchText || t('pages.track.app.noLimit')
        },
        {
          prop: 'status',
          label: t('pages.track.shared.status'),
          width: 74,
          showOverflowTooltip: false,
          formatter: (row: Rule) =>
            hasPerm('sys:track-visual:edit')
              ? h(ElSwitch, {
                  modelValue: row.status ?? 0,
                  activeValue: 1,
                  inactiveValue: 0,
                  onChange: (v: string | number | boolean) => toggleRuleStatus(row, Number(v))
                })
              : enabledTag(row.status)
        },
        {
          prop: 'createTime',
          label: t('pages.track.shared.createTime'),
          width: 140,
          className: 'tabular-nums',
          formatter: (row: Rule) => fmtTrackTimeAuto(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 96,
          fixed: 'right',
          // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
          formatter: (row: Rule) =>
            h('div', { class: 'track-op-cell' }, [
              hasPerm('sys:track-visual:edit')
                ? h(ArtButtonTable, { type: 'edit', onClick: () => showRuleDialog(row) })
                : null,
              hasPerm('sys:track-visual:edit')
                ? h(ArtButtonTable, { type: 'delete', onClick: () => handleRuleDelete(row) })
                : null
            ])
        }
      ]
    },
    transform: {
      responseAdapter: adaptTrackPage
    }
  })

  const loadVisualRules = async (): Promise<void> => {
    if (tab.value !== 'visual' || !appKey.value) return
    const params: Record<string, string | number> = {
      appKey: appKey.value,
      pageNum: 1,
      pageSize: 20
    }
    if (vrStatus.value !== '') params.status = vrStatus.value
    replaceVrParams(params)
    await fetchVisualRules()
  }

  const searchVisualRules = (): void => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.app.visualNeedApp'))
      return
    }
    void loadVisualRules()
  }

  // 切到圈选规则 tab / 应用变化时加载（首载在 appKey 就绪后触发）
  watch([tab, appKey], loadVisualRules, { immediate: true })

  /** 状态开关：整行提交（后端契约 eventName/routePath/matchText/status 可改，selector 只读） */
  const toggleRuleStatus = async (row: Rule, status: number): Promise<void> => {
    try {
      await fetchSaveTrackVisualRule({
        id: row.id,
        eventName: row.eventName,
        routePath: row.routePath,
        matchText: row.matchText,
        status
      })
      row.status = status
    } catch {
      // 开关为受控渲染（不绑 update:modelValue），失败刷新整表对齐服务端
      await refreshVisualRules()
    }
  }

  const showRuleDialog = (row: Rule): void => {
    currentRule.value = { ...row }
    vrDialogVisible.value = true
  }

  const onSubmitRule = async (form: ApiEntity<'TrackVisualRule'>): Promise<void> => {
    try {
      await fetchSaveTrackVisualRule({
        id: form.id,
        eventName: form.eventName,
        routePath: form.routePath,
        matchText: form.matchText,
        status: form.status
      })
    } catch {
      return
    }
    vrDialogVisible.value = false
    await refreshVisualRules()
  }

  const handleRuleDelete = async (row: Rule): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        t('pages.track.app.deleteRuleConfirm', { name: row.eventName }),
        t('pages.track.shared.deleteConfirmTitle'),
        {
          type: 'warning',
          confirmButtonText: t('pages.track.shared.del'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveTrackVisualRule(row.id)
    } catch {
      return
    }
    await refreshVisualRules()
  }
  watch(appKey, endVisual)

  return {
    vrStatus,
    vrDialogVisible,
    currentRule,
    visualToken,
    visualRemainMin,
    visualDrafts,
    pauseDraftPoll,
    resumeDraftPoll,
    enterVisual,
    endVisual,
    confirmDraft,
    discardDraft,
    vrColumns,
    vrData,
    vrLoading,
    vrPagination,
    handleVrSizeChange,
    handleVrCurrentChange,
    searchVisualRules,
    onSubmitRule
  }
}
