import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
import type { FormInstance, FormRules } from 'element-plus'
import { fetchJobCronPreview, fetchSaveJob, type JobCronPreview } from '@/api/system-manage'

export type JobRow = ApiRow<'JobInfoDTO'> & { jobName: string; status: number }
export interface JobTarget {
  generation: number
  serverId?: string
  id?: ApiId
  row?: JobRow
}

function initialForm(row?: JobRow) {
  return {
    id: row?.id,
    jobName: row?.jobName ?? '',
    jobDescription: row?.jobDescription ?? '',
    processorInfo: row?.processorInfo ?? '',
    jobParams: row?.jobParams ?? '',
    timeExpressionType: row?.timeExpression ? 'CRON' : 'API',
    timeExpression: row?.timeExpression ?? ''
  } satisfies ApiEntity<'JobParam'>
}

export function useJobEditor(
  isCurrent: (target: JobTarget) => boolean,
  reload: () => Promise<void>
) {
  const { t } = useI18n()
  const dialogVisible = ref(false)
  const saving = ref(false)
  const saveFailed = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive(initialForm())
  const { markClean, confirmDiscard } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  let editing: JobTarget | undefined
  let openSeq = 0
  const expression = computed(() =>
    dialogVisible.value && form.timeExpressionType === 'CRON' ? form.timeExpression.trim() : ''
  )
  const cronTouched = ref(false)
  const preview = ref<JobCronPreview>()
  const previewFailed = ref(false)
  let previewGeneration = 0
  let previewTimer: ReturnType<typeof setTimeout> | undefined
  let previewRequest: Promise<void> | undefined

  // 输入防抖和保存共用同一请求。旧请求完成时不能覆盖新预览或清空新请求。
  function ensurePreview() {
    const value = expression.value
    if (!value || preview.value) return
    if (previewRequest) return previewRequest
    clearTimeout(previewTimer)
    const generation = previewGeneration
    previewFailed.value = false
    previewRequest = fetchJobCronPreview(value)
      .then((result) => {
        if (generation === previewGeneration) preview.value = result
      })
      .catch(() => {
        if (generation === previewGeneration) previewFailed.value = true
      })
      .finally(() => {
        if (generation === previewGeneration) previewRequest = undefined
      })
    return previewRequest
  }

  watch(
    expression,
    (value, _, onCleanup) => {
      preview.value = undefined
      previewFailed.value = false
      formRef.value?.clearValidate('timeExpression')
      if (!value) return
      previewTimer = setTimeout(ensurePreview, 350)
      onCleanup(() => {
        previewGeneration++
        clearTimeout(previewTimer)
        previewRequest = undefined
      })
    },
    { flush: 'sync' }
  )

  const rules = computed<FormRules>(() => ({
    jobName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.job.jobNamePlaceholder'),
        trigger: 'blur'
      }
    ],
    processorInfo: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.job.processorPlaceholder'),
        trigger: 'change'
      }
    ],
    timeExpression: [
      {
        validator: (_rule, value, callback) => {
          if (form.timeExpressionType === 'CRON' && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.job.cronRequired')))
          } else if (form.timeExpressionType === 'CRON' && preview.value?.valid === false) {
            callback(new Error(preview.value?.error || t('pages.system.job.cronInvalid')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  function closeEditor() {
    openSeq++
    editing = undefined
    saving.value = false
    dialogVisible.value = false
  }

  async function beforeClose(done?: () => void) {
    const seq = openSeq
    const target = editing
    if (!target || saving.value || !(await confirmDiscard())) return
    if (seq !== openSeq || saving.value || !isCurrent(target)) return
    closeEditor()
    done?.()
  }

  const cancelEditor = () => beforeClose()

  function openEditor(target: JobTarget) {
    if (!isCurrent(target)) return
    if (editing) closeEditor()
    openSeq++
    editing = target
    cronTouched.value = false
    saveFailed.value = false
    formRef.value?.clearValidate()
    Object.assign(form, initialForm(target.row))
    // Capture the baseline synchronously, before the first keystroke.
    markClean()
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    const target = editing
    const editor = formRef.value
    if (!target || !editor || !dialogVisible.value || saving.value || !isCurrent(target)) return
    const seq = openSeq
    const current = () => seq === openSeq && isCurrent(target)
    const generation = previewGeneration
    const trigger = form.timeExpressionType
    if (trigger === 'CRON') cronTouched.value = true
    const value = expression.value
    const stillEditing = () =>
      dialogVisible.value &&
      current() &&
      generation === previewGeneration &&
      trigger === form.timeExpressionType &&
      value === expression.value

    saveFailed.value = false
    saving.value = true
    try {
      if (value && !preview.value) {
        await ensurePreview()
        if (!stillEditing() || previewFailed.value) return
      }
      const valid = await editor.validate().catch(() => false)
      if (!valid || !stillEditing()) return
      if (trigger === 'CRON' && preview.value?.valid !== true) return
      await fetchSaveJob({
        ...form,
        timeExpression: value,
        id: target.id,
        serverId: target.serverId
      })
      if (current()) {
        markClean()
        await reload()
      }
    } catch {
      if (current()) saveFailed.value = true
    } finally {
      if (seq === openSeq) saving.value = false
    }
  }

  return {
    dialogVisible,
    form,
    formRef,
    rules,
    saving,
    saveFailed,
    cronTouched,
    expression,
    preview,
    previewFailed,
    ensurePreview,
    openEditor,
    closeEditor,
    beforeClose,
    cancelEditor,
    submit
  }
}
