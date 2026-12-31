<!-- 发站内信：选收件人 + 可选模板占位替换 + 直填内容 -->
<template>
  <div class="message-send-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <!-- 表单为自由增长内容（变量行/多选标签可撑高）：.art-table-card 卡片体 overflow:hidden 裁剪，
           须自备内部滚动（同 track-timeline 范式），防矮视口下发送按钮不可达 -->
      <div class="send-form-wrap">
        <ElForm
          ref="formRef"
          :model="form"
          @submit.prevent="send"
          label-width="auto"
          class="send-form"
        >
          <ElFormItem
            :label="$t('pages.system.messageSend.recipientLabel')"
            prop="recipientIds"
            :error="submitted ? requiredErrors.recipientIds : undefined"
            :rules="[
              {
                type: 'array',
                required: true,
                min: 1,
                message: t('pages.system.messageSend.recipientRequired'),
                trigger: 'change'
              }
            ]"
          >
            <ElSelect
              v-model="form.recipientIds"
              multiple
              filterable
              remote
              :remote-method="searchUsers"
              :loading="userSearching"
              :placeholder="$t('pages.system.messageSend.recipientPlaceholder')"
              style="width: 100%"
              @change="syncSelected"
            >
              <ElOption v-for="u in userOptions" :key="u.value" :label="u.label" :value="u.value" />
            </ElSelect>
          </ElFormItem>

          <ElFormItem :label="$t('pages.system.messageSend.typeLabel')">
            <ElSelect v-model="form.msgType" style="width: 100%">
              <ElOption :label="$t('pages.system.messageSend.typeSystem')" value="system" />
              <ElOption :label="$t('pages.system.messageSend.typeNotice')" value="notice" />
              <ElOption :label="$t('pages.system.messageSend.typeTodo')" value="todo" />
            </ElSelect>
          </ElFormItem>

          <ElFormItem :label="$t('pages.system.messageSend.templateLabel')">
            <ElSelect
              v-model="form.templateId"
              clearable
              :placeholder="$t('pages.system.messageSend.templatePlaceholder')"
              style="width: 100%"
              @change="onTemplateChange"
            >
              <ElOption
                v-for="t in templateOptions"
                :key="t.id"
                :label="`${t.code} · ${t.title}`"
                :value="t.id"
              />
            </ElSelect>
          </ElFormItem>

          <template v-if="!form.templateId">
            <ElFormItem
              :label="$t('pages.system.messageSend.titleLabel')"
              prop="title"
              :error="submitted ? requiredErrors.title : undefined"
              :rules="[
                {
                  required: true,
                  whitespace: true,
                  message: t('pages.system.messageSend.titleRequired'),
                  trigger: 'blur'
                }
              ]"
            >
              <ElInput
                v-model="form.title"
                :placeholder="$t('pages.system.messageSend.titlePlaceholder', { key: '{key}' })"
              />
            </ElFormItem>
            <ElFormItem :label="$t('pages.system.messageSend.contentLabel')">
              <ElInput
                v-model="form.content"
                type="textarea"
                :rows="4"
                :placeholder="$t('pages.system.messageSend.contentPlaceholder', { key: '{key}' })"
              />
            </ElFormItem>
          </template>
          <ElFormItem v-else :label="$t('pages.system.messageSend.templatePreviewLabel')">
            <div class="tpl-preview">
              <div class="tpl-preview-head">
                <ArtSvgIcon icon="ri:mail-open-line" class="tpl-preview-icon" />
                <span class="tpl-preview-title">{{ tplPreview.title }}</span>
              </div>
              <div class="tpl-content">{{ stripHtml(tplPreview.content) }}</div>
            </div>
          </ElFormItem>

          <ElFormItem :label="$t('pages.system.messageSend.varsLabel')">
            <div class="var-list">
              <div v-for="(v, i) in form.vars" :key="i" class="var-row">
                <ElInput
                  v-model="v.key"
                  :placeholder="$t('pages.system.messageSend.varKeyPlaceholder')"
                  class="var-key-input"
                />
                <span class="var-eq">=</span>
                <ElInput
                  v-model="v.value"
                  :placeholder="$t('pages.system.messageSend.varValuePlaceholder')"
                  class="var-val-input"
                />
                <ElButton
                  data-gate-action="delete"
                  link
                  type="danger"
                  @click="form.vars.splice(i, 1)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.messageSend.varDeleteBtn')
                  }}</ElButton
                >
              </div>
              <ElButton
                data-gate-action="edit"
                link
                type="primary"
                @click="form.vars.push({ key: '', value: '' })"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.messageSend.varAddBtn').replace(/^\+\s*/, '')
                }}</ElButton
              >
            </div>
          </ElFormItem>

          <ElFormItem>
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:message:manage'"
              type="primary"
              :loading="sending"
              @click="send"
              ><ArtSvgIcon icon="ri:send-plane-line" class="btn-icon" />{{
                $t('pages.system.messageSend.sendBtn')
              }}</ElButton
            >
          </ElFormItem>
          <section
            v-if="lastOutcome"
            class="send-metrics"
            role="status"
            data-test="message-send-metrics"
          >
            <div class="metric-heading">
              <strong>{{ t('c6DashAuth.send.rate') }} {{ metrics.successRate }}%</strong>
              <span>{{
                t('c6DashAuth.send.totals', { succeeded: metrics.succeeded, total: metrics.total })
              }}</span>
            </div>
            <ElProgress
              :percentage="metrics.successRate"
              :color="metrics.color"
              :show-text="false"
              :aria-label="t('c6DashAuth.send.rate')"
            />
            <p>{{ t('c6DashAuth.send.scope') }}</p>
            <p v-if="!lastOutcome.success" class="last-failure">
              {{
                t('c6DashAuth.send.lastFailed', {
                  reason: t('c6DashAuth.failure.' + lastOutcome.reason)
                })
              }}
            </p>
            <template v-if="metrics.failed">
              <strong>{{ t('c6DashAuth.send.reasons') }}</strong>
              <ul>
                <li v-for="item in metrics.topReasons" :key="item.reason">
                  <span>{{ t('c6DashAuth.failure.' + item.reason) }}</span>
                  <span>{{ item.count }}</span>
                </li>
              </ul>
            </template>
          </section>
        </ElForm>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { computed, reactive, nextTick, ref, onMounted } from 'vue'
  import type { FormInstance } from 'element-plus'
  import { fetchMsgTemplateList, fetchSendMessage } from '@/api/message'
  import { describeRequestFailure } from '../message/requestFailure'
  import { messageSendMetrics, type DeliveryOutcome } from './messageSendMetrics'
  import { isCanceledError } from '@/utils/sys/error-handle'
  import { useUserSelectSearch } from '@/hooks'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'MessageSend' })

  const { t } = useI18n()

  // 收件人远程搜索：成千账号场景不下全量（默认 50 条 + 关键字防抖查询）
  const { userOptions, userSearching, searchUsers, syncSelected } = useUserSelectSearch()
  type Template = Awaited<ReturnType<typeof fetchMsgTemplateList>>[number]
  type Id = NonNullable<Template['id']>
  type TemplateOption = Template & { id: Id }
  const templateOptions = ref<TemplateOption[]>([])
  const outcomes = ref<DeliveryOutcome[]>([])
  const metrics = computed(() => messageSendMetrics(outcomes.value))
  const lastOutcome = computed(() => outcomes.value.at(-1))
  const sending = ref(false)
  const tplPreview = reactive({ title: '', content: '' })

  const form = reactive({
    recipientIds: [] as Id[],
    msgType: 'system',
    templateId: undefined as Id | undefined,
    title: '',
    content: '',
    vars: [] as Array<{ key: string; value: string }>
  })

  const submitted = ref(false)
  const formRef = ref<FormInstance>()
  const { markClean } = useFormDirtyGuard(() => form, { watchRouteLeave: true })
  const requiredErrors = computed(() => ({
    recipientIds: !form.recipientIds.length ? t('pages.system.messageSend.recipientRequired') : '',
    title:
      !form.templateId && !form.title?.trim() ? t('pages.system.messageSend.titleRequired') : ''
  }))

  const stripHtml = (html: string) => (html || '').replace(/<[^>]+>/g, '')

  const onTemplateChange = (id?: Id) => {
    const tpl = templateOptions.value.find((t) => t.id === id)
    tplPreview.title = tpl?.title || ''
    tplPreview.content = tpl?.content || ''
  }

  const send = async () => {
    if (sending.value) return
    submitted.value = true
    if (Object.values(requiredErrors.value).some(Boolean)) return
    if (!(await formRef.value?.validate().catch(() => false))) return
    if (sending.value) return
    const params: Record<string, string> = Object.create(null)
    form.vars.forEach((v) => {
      if (v.key?.trim()) params[v.key.trim()] = v.value ?? ''
    })
    sending.value = true
    try {
      await fetchSendMessage({
        templateId: form.templateId || undefined,
        title: form.title,
        content: form.content,
        msgType: form.msgType,
        params,
        recipientIds: form.recipientIds
      })
      outcomes.value.push({ success: true })
      Object.assign(form, {
        recipientIds: [],
        msgType: 'system',
        templateId: undefined,
        title: '',
        content: '',
        vars: []
      })
      submitted.value = false
      syncSelected([])
      markClean()
      nextTick(() => formRef.value?.clearValidate())
    } catch (error) {
      if (!isCanceledError(error)) {
        outcomes.value.push({ success: false, reason: describeRequestFailure(error).reason })
      }
    } finally {
      sending.value = false
    }
  }

  onMounted(async () => {
    try {
      const templates = (await fetchMsgTemplateList()) || []
      templateOptions.value = templates.filter((row): row is TemplateOption => row.id != null)
    } catch {
      // The request layer reports the error. Direct messages remain available.
      templateOptions.value = []
    }
  })
</script>

<style lang="scss" scoped>
  .message-send-page {
    .art-table-card :deep(.el-card__body) {
      display: flex;
      flex-direction: column;
    }

    .send-form-wrap {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      min-height: 0;
      padding: 20px 24px 28px;
      overflow-y: auto;

      /* 仅占位文字不拦截点击，避免点空白处无法展开下拉 */
      :deep(.el-select .el-select__placeholder) {
        pointer-events: none;
      }
    }

    .send-form {
      box-sizing: border-box;
      width: 100%;
      max-width: 760px;
      padding: 24px 28px;
      margin: 0 auto;
      background: var(--art-surface-subtle);
      border: 1px solid var(--default-border);
      border-radius: var(--art-radius-md, 8px);

      @media (width <= 640px) {
        padding: 16px;
      }
    }

    .send-metrics {
      display: grid;
      gap: 8px;
      padding-top: 16px;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-regular);
      border-top: 1px solid var(--el-border-color);

      .metric-heading,
      li {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
        justify-content: space-between;
      }

      .last-failure {
        color: color-mix(in srgb, var(--el-color-danger) 45%, var(--el-text-color-primary));
      }
    }

    .var-list {
      width: 100%;
    }

    .var-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 8px;
    }

    .var-key-input {
      flex: 1 1 160px;
      min-width: 140px;
    }

    .var-val-input {
      flex: 2 1 220px;
      min-width: 180px;
    }

    .var-eq {
      flex-shrink: 0;
      color: var(--el-text-color-secondary);
    }

    .tpl-preview {
      width: 100%;
      padding: 12px 14px;
      background: color-mix(in srgb, var(--el-fill-color-light) 65%, var(--default-box-color));
      border: 1px solid var(--default-border);
      border-radius: 8px;

      .tpl-preview-head {
        display: flex;
        gap: 8px;
        align-items: center;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--el-border-color-lighter);
      }

      .tpl-preview-icon {
        flex-shrink: 0;
        font-size: 15px;
        color: var(--el-color-primary);
      }

      .tpl-preview-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--art-gray-900);
      }

      .tpl-content {
        margin-top: 8px;
        font-size: 13px;
        line-height: 1.65;
        color: var(--el-text-color-secondary);
        white-space: pre-wrap;
      }
    }
  }
</style>
