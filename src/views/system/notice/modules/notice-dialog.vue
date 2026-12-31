<!-- 通知公告新增/编辑弹窗：分类/置顶/富文本内容 + 可见范围（全部 / 按员工·部门穿梭框） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.notice.addBtn') : $t('pages.system.notice.editTitle')"
    width="min(820px, 94vw)"
    align-center
    class="notice-dialog"
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="15">
          <ElFormItem :label="$t('pages.system.notice.colTitle')" prop="title">
            <ElInput
              v-model="formData.title"
              :placeholder="$t('pages.system.notice.formTitlePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="9">
          <ElFormItem :label="$t('pages.system.notice.colCategory')" prop="category">
            <ElSelect
              v-model="formData.category"
              :placeholder="$t('pages.system.notice.formCategoryPlaceholder')"
              class="w-full"
              style="width: 100%"
            >
              <ElOption
                v-for="opt in CATEGORY_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="15">
          <ElFormItem :label="$t('pages.system.notice.colScope')" prop="allVisible">
            <ElRadioGroup v-model="formData.allVisible" :disabled="!scopeReady">
              <ElRadio :value="1">{{ $t('pages.system.notice.scopeAll') }}</ElRadio>
              <ElRadio :value="0">{{ $t('pages.system.notice.scopeCustom') }}</ElRadio>
            </ElRadioGroup>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="9">
          <ElFormItem :label="$t('pages.system.notice.colTop')" prop="isTop">
            <ElSwitch v-model="formData.isTop" :active-value="1" :inactive-value="0" />
          </ElFormItem>
        </ElCol>
      </ElRow>
      <ElAlert
        v-if="detailState === 'failed'"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton data-gate-action="query" link @click="loadDetail">
          {{ $t('common.session.retry') }}
        </ElButton>
      </ElAlert>
      <ElFormItem
        v-if="scopeReady && formData.allVisible === 0"
        :label="$t('pages.system.notice.scopeTargetLabel')"
      >
        <ElAlert
          v-if="deptLoadState === 'failed'"
          type="error"
          :closable="false"
          :title="$t('common.session.loadFailed')"
          class="notice-dept-error"
        >
          <ElButton data-gate-action="query" link @click="retryDeptSelect">
            {{ $t('common.session.retry') }}
          </ElButton>
        </ElAlert>
        <ElTransfer
          v-model="selectedKeys"
          :data="transferData"
          filterable
          :filter-method="onTransferFilter"
          :titles="[
            $t('pages.system.notice.transferSourceTitle'),
            $t('pages.system.notice.transferTargetTitle')
          ]"
          :props="{ key: 'key', label: 'label' }"
          class="notice-transfer"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.notice.contentLabel')" prop="content">
        <ArtWangEditor
          v-if="visible"
          :key="editorKey"
          :inert="saving"
          v-model="formData.content"
          height="300px"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="saving || detailState === 'loading'"
          :disabled="!scopeReady"
          @click="handleSubmit"
        >
          {{ $t('pages.system.notice.submitBtn') }}
        </ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage } from 'element-plus'
  import { sanitizeSafeHtml } from '@/directives/business/safeHtml'
  import ArtWangEditor from '@/components/core/forms/art-wang-editor/index.vue'
  import {
    fetchDeptSelect,
    fetchNoticeDetail,
    type NoticeScope,
    type fetchSaveNotice
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks'
  import { useI18n } from 'vue-i18n'

  type NoticeForm = Parameters<typeof fetchSaveNotice>[0]
  type ApiId = NoticeScope['scopeId']

  interface Props {
    visible: boolean
    type: string
    noticeData?: NoticeForm
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: NoticeForm): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '108px' : '84px'))

  const CATEGORY_OPTIONS = computed(() => [
    { label: t('pages.system.notice.categoryNotice'), value: 'notice' },
    { label: t('pages.system.notice.categoryAnnouncement'), value: 'announcement' },
    { label: t('pages.system.notice.categoryWarning'), value: 'warning' }
  ])

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const defaultForm = () => ({
    id: undefined as ApiId | undefined,
    title: '',
    category: 'notice',
    isTop: 0,
    allVisible: 1,
    content: ''
  })
  const formData = reactive(defaultForm())

  // 穿梭框：员工(u:)与部门(d:)合并为一个数据源，key 前缀区分类型。
  // 员工成千账号场景不下全量：远程搜索（默认 50 条 + 关键字防抖），部门量小全量本地过滤
  const { userOptions, searchUsers, syncSelected, ensureUsers } = useUserSelectSearch()
  const deptOptions = ref<Array<{ label: string; value: ApiId }>>([])
  const deptLoadState = ref<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const selectedKeys = ref<string[]>([])

  const { markClean, beforeClose } = useFormDirtyGuard(
    () => ({ form: formData, recipients: selectedKeys.value }),
    {
      enabled: dialogVisible,
      watchRouteLeave: true
    }
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const transferData = computed(() => [
    ...deptOptions.value.map((d) => ({
      key: `d:${d.value}`,
      scopeId: d.value,
      label: t('pages.system.notice.transferDeptLabel', { name: d.label })
    })),
    ...userOptions.value.map((u) => ({
      key: `u:${u.value}`,
      scopeId: u.value,
      label: t('pages.system.notice.transferUserLabel', { name: u.label })
    }))
  ])

  // 穿梭框只认带前缀的字符串键。详情优先于候选项，避免同一个 ID 在回显时改变类型。
  const detailIds = new Map<string, ApiId>()
  const optionIds = computed(
    () => new Map(transferData.value.map((item) => [item.key, item.scopeId]))
  )
  const scopeIdFor = (key: string): ApiId =>
    detailIds.get(key) ?? optionIds.value.get(key) ?? key.slice(2)

  /** 穿梭框过滤：部门本地过滤；关键字变化时防抖触发员工远程搜索（远程结果本身即匹配，直接放行） */
  let lastFilterQuery = ''
  const onTransferFilter = (query: string, item: Record<string, unknown>): boolean => {
    if (query !== lastFilterQuery) {
      lastFilterQuery = query
      searchUsers(query)
    }
    return String(item.label ?? '').includes(query)
  }

  // 已选员工同步进选项缓存，防远程结果刷新后已选标签退化为原始 id
  watch(selectedKeys, (keys) => {
    syncSelected(keys.filter((k) => k.startsWith('u:')).map(scopeIdFor))
  })

  /** 富文本空正文判定：编辑器空段落是 <p><br></p>（还有 &nbsp; 空白），不能只看字符串非空；纯图片/视频算有内容 */
  const isRichTextBlank = (html: unknown): boolean => {
    if (typeof html !== 'string') return true
    if (/<(img|video|source)[\s>]/i.test(html)) return false
    return (
      html
        .replace(/<[^>]*>/g, ' ')
        .replace(/&(nbsp|#(?:0*160|x0*a0));/gi, ' ')
        .trim() === ''
    )
  }

  const rules = computed<FormRules>(() => ({
    title: [
      {
        required: true,
        message: t('pages.system.notice.formTitlePlaceholder'),
        trigger: ['blur', 'change']
      }
    ],
    category: [
      {
        required: true,
        message: t('pages.system.notice.formCategoryPlaceholder'),
        trigger: 'change'
      }
    ],
    content: [
      {
        required: true,
        trigger: 'blur',
        validator: (_rule, value, callback) => {
          if (isRichTextBlank(value)) {
            callback(new Error(t('pages.system.notice.formContentPlaceholder')))
          } else {
            callback()
          }
        }
      }
    ]
  }))

  let cachedDepts: Array<{ label: string; value: ApiId }> | null = null
  let deptRequestSeq = 0
  const loadTransferSource = async () => {
    if (cachedDepts) {
      deptOptions.value = cachedDepts
      deptLoadState.value = 'ready'
      return
    }
    if (deptOptions.value.length) return
    const request = ++deptRequestSeq
    deptLoadState.value = 'loading'
    try {
      const loaded = await fetchDeptSelect()
      if (request !== deptRequestSeq) return
      cachedDepts = loaded || []
      deptOptions.value = cachedDepts
      deptLoadState.value = 'ready'
    } catch {
      if (request !== deptRequestSeq) return
      cachedDepts = null
      deptOptions.value = []
      deptLoadState.value = 'failed'
    }
  }

  const retryDeptSelect = () => {
    cachedDepts = null
    deptOptions.value = []
    void loadTransferSource()
  }

  const detailState = ref<'loading' | 'ready' | 'failed'>('ready')
  const scopeReady = computed(() => detailState.value === 'ready')
  let revision = 0
  const editorKey = ref(0)
  let initial = defaultForm()

  const loadDetail = async () => {
    const current = ++revision
    const owns = () => current === revision && props.visible
    detailState.value = 'loading'
    try {
      if (initial.id == null) throw new Error('Missing notice ID')
      const detail = await fetchNoticeDetail(initial.id)
      if (!owns()) return
      const visibility = detail?.allVisible
      const scopes: NoticeScope[] = visibility === 0 ? detail.scopeList : []
      if (
        (detail?.id != null && String(detail.id) !== String(initial.id)) ||
        (visibility !== 0 && visibility !== 1) ||
        !Array.isArray(scopes) ||
        scopes.some((s) => ![1, 2].includes(s?.scopeType) || s.scopeId == null)
      ) {
        detailState.value = 'failed'
        return
      }
      const users = scopes.filter((s) => s.scopeType === 1).map((s) => s.scopeId)
      if (users.length) await ensureUsers(users)
      if (!owns()) return
      formData.allVisible = visibility
      selectedKeys.value = scopes.map((scope) => {
        const key = `${scope.scopeType === 2 ? 'd' : 'u'}:${scope.scopeId}`
        detailIds.set(key, scope.scopeId)
        return key
      })
      // 重试也沿用打开时的基线，等待期间的标题、正文修改仍是草稿。
      markClean({ form: { ...initial, allVisible: visibility }, recipients: selectedKeys.value })
      detailState.value = 'ready'
    } catch {
      if (owns()) detailState.value = 'failed'
    }
  }

  onBeforeUnmount(() => {
    revision++
    deptRequestSeq++
  })

  watch(
    [() => props.visible, () => props.type, () => props.noticeData?.id],
    ([visible, type]) => {
      revision++
      editorKey.value++
      if (!visible) return
      const d = props.noticeData || {}
      initial = {
        id: d.id ?? undefined,
        title: d.title ?? '',
        category: d.category || 'notice',
        isTop: d.isTop ?? 0,
        allVisible: d.allVisible ?? 1,
        content: sanitizeSafeHtml(d.content)
      }
      Object.assign(formData, initial)
      detailIds.clear()
      selectedKeys.value = []
      markClean()
      formRef.value?.clearValidate()
      if (type === 'edit') void loadDetail()
      else detailState.value = 'ready'
    },
    { immediate: true }
  )

  watch(
    () => formData.allVisible,
    (val) => {
      if (val === 0) void loadTransferSource()
    }
  )

  watch(
    () => formData.content,
    (val) => {
      if (!isRichTextBlank(val)) {
        formRef.value?.clearValidate('content')
      }
    }
  )

  const handleSubmit = async () => {
    if (props.saving || !props.visible || !scopeReady.value || !formRef.value) return
    const current = revision
    await formRef.value.validate((valid) => {
      if (!valid || current !== revision || props.saving || !scopeReady.value) return
      if (formData.allVisible === 0 && selectedKeys.value.length === 0) {
        ElMessage.warning(t('pages.system.notice.scopeRequired'))
        return
      }
      const scopeList =
        formData.allVisible === 0
          ? selectedKeys.value.map((key) => ({
              scopeType: key.startsWith('d:') ? 2 : 1,
              scopeId: scopeIdFor(key)
            }))
          : []
      emit('submit', { ...formData, scopeList })
    })
  }
</script>

<style lang="scss" scoped>
  .notice-transfer {
    width: 100%;

    :deep(.el-transfer-panel) {
      width: min(300px, 100%);
    }
  }
</style>

<!-- 弹窗内容 teleport 到 body，穿梭框+富文本叠加超高时需非 scoped 类限定滚动（同 track-app-dialog 范式），防矮视口下提交按钮挤出视口 -->
<style>
  .notice-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
