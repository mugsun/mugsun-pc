<template>
  <div class="ai-gen-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="ai-gen-toolbar">
        <h3>{{ title }}</h3>
        <ElSelect
          v-model="modelId"
          class="ai-gen-model-select"
          :placeholder="$t('aiGen.selectModel')"
          clearable
          filterable
        >
          <ElOption v-for="m in models" :key="m.id" :label="m.modelName" :value="m.id" />
        </ElSelect>
        <ElButton data-gate-action="edit" @click="fillDemo">
          <ArtSvgIcon icon="ri:file-text-line" class="btn-icon" />{{ $t('aiGen.fillDemo') }}
        </ElButton>
        <ElButton data-gate-action="query" @click="reset">
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{ $t('aiGen.reset') }}
        </ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="streaming" @click="generate">
          <ArtSvgIcon v-if="!streaming" icon="ri:magic-line" class="btn-icon" />{{
            $t('aiGen.generate')
          }}
        </ElButton>
        <ElButton data-gate-action="query" :disabled="!output" @click="copyOutput">
          <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{ $t('common.copy') }}
        </ElButton>
        <ElButton data-gate-action="export" :disabled="!output" @click="doExport">
          <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{ $t('aiGen.export') }}
        </ElButton>
      </div>
      <div class="ai-gen-body" :class="{ stacked: type === 'layout' }">
        <div class="ai-gen-settings">
          <ElForm ref="formRef" :model="form" :rules="formRules" label-width="auto">
            <ElFormItem v-if="type === 'poster'" :label="$t('aiGen.title')" prop="title">
              <ElInput
                ref="titleInputRef"
                v-model="form.title"
                maxlength="15"
                show-word-limit
                :placeholder="$t('aiGen.titlePlaceholder')"
              />
            </ElFormItem>
            <ElFormItem v-else :label="$t('aiGen.topic')" prop="topic">
              <ElInput
                ref="topicInputRef"
                v-model="form.topic"
                :placeholder="$t('aiGen.topicPlaceholder')"
              />
            </ElFormItem>
            <ElFormItem v-if="type === 'poster'" :label="$t('aiGen.subtitle')">
              <ElInput v-model="form.subtitle" />
            </ElFormItem>
            <ElFormItem v-if="type === 'product'" :label="$t('aiGen.category')">
              <ElSelect v-model="form.category" style="width: 100%">
                <ElOption
                  v-for="c in productCategories"
                  :key="c.key"
                  :label="$t(c.i18n)"
                  :value="c.key"
                />
              </ElSelect>
            </ElFormItem>
            <ElFormItem :label="$t('aiGen.style')">
              <ElSelect
                v-if="type === 'poster'"
                v-model="form.style"
                filterable
                style="width: 100%"
              >
                <ElOption
                  v-for="s in posterStyles"
                  :key="s.key"
                  :label="$t(s.i18n)"
                  :value="s.key"
                />
              </ElSelect>
              <ElInput v-else v-model="form.style" :placeholder="$t('aiGen.stylePlaceholder')" />
            </ElFormItem>
            <ElFormItem v-if="type === 'layout'" :label="$t('aiGen.preset')">
              <ElSelect v-model="form.preset" style="width: 100%" @change="onPreset">
                <ElOption label="A4 794×1123" value="a4" />
                <ElOption :label="$t('aiGen.sizeSocial')" value="social" />
                <ElOption :label="$t('aiGen.sizeBanner')" value="banner" />
                <ElOption :label="$t('aiGen.sizePhone')" value="phone" />
                <ElOption :label="$t('aiGen.sizeSquare')" value="square" />
                <ElOption :label="$t('aiGen.sizePoster')" value="poster" />
                <ElOption :label="$t('aiGen.sizeCustom')" value="custom" />
              </ElSelect>
            </ElFormItem>
            <ElFormItem v-if="type === 'layout'" :label="$t('aiGen.size')">
              <div class="ai-gen-size-row">
                <ElInputNumber
                  v-model="form.width"
                  :min="100"
                  :max="2000"
                  controls-position="right"
                />
                <span class="ai-gen-size-sep" aria-hidden="true">×</span>
                <ElInputNumber
                  v-model="form.height"
                  :min="100"
                  :max="2000"
                  controls-position="right"
                />
              </div>
            </ElFormItem>
            <ElFormItem :label="$t('aiGen.extra')">
              <ElInput
                v-model="form.extra"
                type="textarea"
                :rows="4"
                :placeholder="$t('aiGen.extraPlaceholder')"
              />
            </ElFormItem>
          </ElForm>
        </div>
        <div class="ai-gen-preview">
          <div class="ai-gen-preview__label">{{ $t('aiGen.preview') }}</div>
          <div v-if="!output" class="ai-gen-preview__empty">
            <ArtEmptyState
              scene="empty-ai"
              size="compact"
              :description="$t('aiGen.outputPlaceholder')"
            />
          </div>
          <!-- svgSafe 经 DOMPurify.sanitize（SVG profile + 禁用 script/foreignObject/事件属性）净化 -->
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div v-else-if="type === 'svg' && svgSafe" class="ai-gen-preview__svg" v-html="svgSafe" />
          <pre v-else class="ai-gen-preview__body">{{ output }}</pre>
        </div>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage, type FormInstance, type FormRules, type InputInstance } from 'element-plus'
  import DOMPurify from 'dompurify'
  import { fetchAiGenExport, fetchAiGenStream, fetchAiModelPage } from '../../api'
  import {
    buildGenPrompt,
    categoryForModel,
    POSTER_STYLES,
    PRODUCT_CATEGORIES,
    styleForModel
  } from './genPrompt'

  const props = defineProps<{ type: string; title: string }>()
  const { t, locale } = useI18n()

  const posterStyles = POSTER_STYLES
  const productCategories = PRODUCT_CATEGORIES

  const modelId = ref<string | number | null>(null)
  const models = ref<any[]>([])
  const formRef = ref<FormInstance>()
  const titleInputRef = ref<InputInstance>()
  const topicInputRef = ref<InputInstance>()
  const form = reactive({
    topic: '',
    title: '',
    subtitle: '',
    style: '',
    category: '',
    extra: '',
    preset: 'a4',
    width: 794,
    height: 1123
  })
  const formRules = computed<FormRules>(() => ({
    title: [
      {
        required: true,
        whitespace: true,
        message: t('aiGen.enterTitle'),
        trigger: 'blur'
      }
    ],
    topic: [
      {
        required: true,
        whitespace: true,
        message: t('aiGen.enterTopic'),
        trigger: 'blur'
      }
    ]
  }))
  const output = ref('')
  const streaming = ref(false)
  let abort: AbortController | null = null
  onBeforeUnmount(() => {
    abort?.abort()
    abort = null
  })

  const svgSafe = computed(() => {
    if (props.type !== 'svg' || !output.value.includes('<svg')) return ''
    const m = output.value.match(/<svg[\s\S]*?<\/svg>/i)
    if (!m) return ''
    return DOMPurify.sanitize(m[0], {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
      FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover']
    })
  })

  function onPreset(v: string) {
    const map: Record<string, [number, number]> = {
      a4: [794, 1123],
      social: [756, 567],
      banner: [1134, 302],
      phone: [378, 680],
      square: [945, 945],
      poster: [1890, 945]
    }
    if (map[v]) {
      form.width = map[v][0]
      form.height = map[v][1]
    }
  }

  async function loadModels() {
    const res = await fetchAiModelPage({ pageNum: 1, pageSize: 50, modelType: 'chat' })
    models.value = res?.records ?? []
    const def = models.value.find((m) => m.defaultFlag === 1)
    if (def) modelId.value = def.id
  }

  function fillDemo() {
    form.topic = t('aiGen.demoTopic', { title: props.title })
    form.title = t('aiGen.demoTitle')
    form.subtitle = t('aiGen.demoSubtitle')
    form.style = props.type === 'poster' ? posterStyles[0].key : t('aiGen.demoStyle')
    form.category = productCategories[0].key
    form.extra = t('aiGen.demoExtra')
    nextTick(() => formRef.value?.clearValidate())
  }

  function reset() {
    form.topic = ''
    form.title = ''
    form.subtitle = ''
    form.style = ''
    form.category = ''
    form.extra = ''
    output.value = ''
    abort?.abort()
    streaming.value = false
    nextTick(() => formRef.value?.clearValidate())
  }

  async function generate() {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) {
      if (props.type === 'poster') titleInputRef.value?.focus()
      else topicInputRef.value?.focus()
      return
    }
    const topic = props.type === 'poster' ? form.title.trim() : form.topic.trim()
    output.value = ''
    streaming.value = true
    // 发给模型的内容固定中文，只有「输出语言」随界面语言
    const prompt = buildGenPrompt(props.type, form, locale.value)
    abort = await fetchAiGenStream(
      props.type,
      {
        modelId: modelId.value,
        prompt,
        topic,
        title: form.title,
        subtitle: form.subtitle,
        style: styleForModel(props.type, form.style),
        category: categoryForModel(form.category),
        extra: form.extra,
        width: form.width,
        height: form.height
      },
      {
        onChunk: (chunk) => {
          output.value += chunk
        },
        onError: (m) => {
          const raw = String(m || '')
          const refused = /ECONNREFUSED|Connection refused|finishConnect|connect timed out/i.test(
            raw
          )
          ElMessage.error(refused ? t('aiGen.modelUnreachable') : raw)
          streaming.value = false
        },
        onDone: () => {
          streaming.value = false
        }
      }
    )
  }

  const { copy: writeClipboard } = useClipboard({ legacy: true })

  async function copyOutput() {
    if (!output.value) return
    try {
      await writeClipboard(output.value)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.error(t('common.copyFailed'))
    }
  }

  async function doExport() {
    await fetchAiGenExport(props.type, {
      content: output.value,
      ...form,
      style: styleForModel(props.type, form.style),
      category: categoryForModel(form.category)
    })
    ElMessage.success(t('aiGen.exported'))
  }

  onMounted(loadModels)
</script>

<style scoped>
  .ai-gen-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .ai-gen-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ai-gen-toolbar h3 {
    margin: 0;
    margin-right: auto;
    font-size: 16px;
    font-weight: 600;
  }

  .ai-gen-model-select {
    width: 220px;
  }

  .ai-gen-size-row {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    max-width: 360px;
  }

  .ai-gen-size-row :deep(.el-input-number) {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
  }

  .ai-gen-size-row :deep(.el-input__inner) {
    text-align: left;
  }

  .ai-gen-size-sep {
    flex-shrink: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    user-select: none;
  }

  .ai-gen-page :deep(.el-card) {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .ai-gen-settings {
    min-height: 0;
    overflow: auto;
  }

  /* 表单最后一项的下边距和下方的间隔重复：矮屏时正好多出十几像素，冒出一条没用的滚动条 */
  .ai-gen-settings :deep(.el-form-item:last-child) {
    margin-bottom: 0;
  }

  .ai-gen-page :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .ai-gen-body {
    display: grid;
    flex: 1;
    grid-template-columns: 360px 1fr;
    gap: 16px;
    min-height: 0;
    overflow: hidden;
  }

  .ai-gen-body.stacked {
    grid-template-rows: auto minmax(260px, 1fr);
    grid-template-columns: 1fr;
  }

  .ai-gen-preview {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    padding: 14px 16px;
    overflow: auto;
    background: var(--el-fill-color-extra-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-md, 8px);
  }

  .ai-gen-preview__label {
    flex-shrink: 0;
    margin-bottom: 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
  }

  .ai-gen-preview__empty {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 220px;
  }

  .ai-gen-preview__body {
    margin: 0;
    font-size: 13px;
    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  .ai-gen-preview__svg :deep(svg) {
    max-width: 100%;
    height: auto;
  }

  @media (width <= 900px) {
    .ai-gen-page :deep(.el-card__body) {
      overflow-y: auto;
    }

    .ai-gen-body,
    .ai-gen-body.stacked {
      grid-template-rows: auto minmax(260px, auto);
      grid-template-columns: minmax(0, 1fr);
      overflow-y: auto;
    }

    .ai-gen-settings {
      width: 100%;
      min-width: 0;
      overflow: visible;
    }

    .ai-gen-preview {
      min-width: 0;
      min-height: 240px;
    }
  }

  @media (width <= 640px) {
    .ai-gen-model-select {
      width: 100%;
    }
  }
</style>
