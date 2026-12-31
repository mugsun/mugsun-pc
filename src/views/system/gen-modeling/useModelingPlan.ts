import { ref, reactive, computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { summarizePlan, type Risk, type Change } from './ddlRiskGrader'

const stageNames = ['draft', 'build', 'tables', 'columns', 'preview', 'save', 'apply'] as const
type Stage = (typeof stageNames)[number]
type Work = () => Promise<void>
export type StageState = {
  status: 'idle' | 'loading' | 'failed' | 'done'
  error: string
  retry?: Work
}

export function useDdlLabels() {
  const { t } = useI18n()
  const riskLabel = (risk: Risk) => t('c5LowcodeGen.ddl.' + risk)
  const describe = (item: Change) => t('c5LowcodeGen.reason.' + item.reason)
  return { riskLabel, describe }
}

export function useModelingPlan(getSession: () => number) {
  const { t } = useI18n()
  const { riskLabel, describe } = useDdlLabels()
  const ddlVisible = ref(false)
  const ddlText = ref('')
  const stages = reactive(
    Object.fromEntries(stageNames.map((name) => [name, { status: 'idle', error: '' }])) as Record<
      Stage,
      StageState
    >
  )
  const resetStage = (key: Stage) => {
    stages[key] = { status: 'idle', error: '' }
  }
  const runStage = async (key: Stage, work: Work, retry: Work) => {
    if (stages[key].status === 'loading') return
    stages[key] = { status: 'loading', error: '' }
    const state = stages[key]
    const current = getSession()
    const active = () => current === getSession() && state === stages[key]
    try {
      await work()
      if (active()) state.status = 'done'
    } catch (error) {
      if (!active()) return
      state.error =
        error instanceof Error && error.message ? error.message : t('common.session.loadFailed')
      state.retry = retry
      state.status = 'failed'
    }
  }
  const retryStage = async (key: Stage) => {
    if (stages[key].status === 'failed') await stages[key].retry?.()
  }
  const plan = ref<Change[]>([])
  const summary = computed(() => summarizePlan(plan.value))
  const pendingAction = shallowRef<Work>()
  const planTitle = ref('')
  const applying = ref(false)
  let applySeq = 0
  const clearAction = () => {
    applySeq++
    applying.value = false
    pendingAction.value = undefined
    resetStage('apply')
  }
  watch(
    ddlVisible,
    (visible) => {
      if (!visible) clearAction()
    },
    { flush: 'sync' }
  )

  const resetPlan = () => {
    ddlVisible.value = false
    clearAction()
    plan.value = []
    planTitle.value = ddlText.value = ''
    for (const key of stageNames) resetStage(key)
  }

  const openDdlPlan = (items: Change[], title: string, text: string, action?: Work) => {
    clearAction()
    plan.value = items
    pendingAction.value = action
    planTitle.value = title
    ddlText.value = text
    ddlVisible.value = true
  }
  const applyDdlPlan = async (): Promise<void> => {
    const action = pendingAction.value
    if (!action || applying.value || !ddlVisible.value) return
    const current = getSession()
    const seq = ++applySeq
    const active = () =>
      seq === applySeq &&
      current === getSession() &&
      ddlVisible.value &&
      pendingAction.value === action
    applying.value = true
    try {
      const highlights = plan.value.filter((item) => item.risk === summary.value.highest)
      const message = [
        planTitle.value,
        t('c5LowcodeGen.ddl.highest', { risk: riskLabel(summary.value.highest) }),
        ...highlights
          .slice(0, 6)
          .map((item) => describe(item) + ' · ' + item.subject.slice(0, 120)),
        ...(highlights.length > 6 ? [t('c5LowcodeGen.ddl.more', { n: highlights.length - 6 })] : [])
      ].join('\n')
      try {
        await ElMessageBox.confirm(message, t('c5LowcodeGen.ddl.confirm'), {
          type: summary.value.highest === 'high' ? 'error' : 'warning',
          closeOnClickModal: false,
          confirmButtonText: t('c5LowcodeGen.ddl.apply')
        })
      } catch {
        return
      }
      if (!active()) return
      await runStage(
        'apply',
        async () => {
          await action()
          if (active()) ddlVisible.value = false
        },
        applyDdlPlan
      )
    } finally {
      if (seq === applySeq) applying.value = false
    }
  }

  return {
    stages,
    resetStage,
    resetPlan,
    runStage,
    retryStage,
    ddlVisible,
    ddlText,
    plan,
    summary,
    pendingAction,
    planTitle,
    applying,
    openDdlPlan,
    applyDdlPlan
  }
}
