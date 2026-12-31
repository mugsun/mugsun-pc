<!-- 审批业务表单渲染：按字段权限只读/隐藏，支持取值/校验（发起、办理、查看三态复用） -->
<template>
  <FormCreate v-if="hasForm" :key="revision" v-model:api="fApi" :rule="rule" :option="option" />
  <ArtEmptyState
    scene="empty-flow"
    size="compact"
    v-else
    :description="$t('pages.system.flowCenter.noForm')"
  />
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { ref, shallowRef, watch } from 'vue'
  import formCreate from '@form-create/element-ui'
  import { useFormCreate } from '@/plugins/form-create'

  type Perm = 'READ' | 'WRITE' | 'NONE'

  const props = defineProps<{
    generation?: number
    schema?: string // sys_form.form_schema
    optionJson?: string // sys_form.form_option
    data?: Record<string, unknown> // 已填数据（instance.variable）
    perms?: Record<string, Perm> // 字段级权限
    readonly?: boolean // 整表单只读（查看态）
  }>()

  // 按需注册 form-create 运行时（随本路由懒加载）
  useFormCreate()

  const emit = defineEmits<{ invalid: [generation: number | undefined] }>()
  interface FormApi {
    coverValue(data: Record<string, unknown>): void
    hidden(value: boolean, field: string): void
    disabled(value: boolean, field: string): void
    formData(): Record<string, unknown>
    validate(): Promise<unknown>
  }
  const fApi = shallowRef<FormApi>()
  const rule = shallowRef<Record<string, unknown>[]>([])
  const option = shallowRef<Record<string, unknown>>({})
  const hasForm = ref(false)
  const ready = ref(false)
  const revision = ref(0)

  const invalid = () => {
    ready.value = false
    hasForm.value = false
    emit('invalid', props.generation)
  }
  watch(
    () => [
      props.generation,
      props.schema,
      props.optionJson,
      props.data,
      props.perms,
      props.readonly
    ],
    () => {
      revision.value++
      ready.value = false
      fApi.value = undefined
      rule.value = []
      option.value = {}
      hasForm.value = false
      if (!props.schema) return
      try {
        const parsed: unknown = formCreate.parseJson(props.schema)
        const opt = props.optionJson ? JSON.parse(props.optionJson) : {}
        if (
          !Array.isArray(parsed) ||
          !Array.isArray(JSON.parse(props.schema)) ||
          !opt ||
          typeof opt !== 'object' ||
          Array.isArray(opt)
        )
          return invalid()
        rule.value = parsed
        opt.submitBtn = false
        opt.resetBtn = false
        if (props.readonly) opt.form = { ...(opt.form || {}), disabled: true }
        if (props.data) opt.formData = props.data
        option.value = opt
        hasForm.value = true
      } catch {
        invalid()
      }
    },
    { immediate: true }
  )
  watch(fApi, (api) => {
    ready.value = false
    if (!api || !hasForm.value) return
    try {
      if (props.data) api.coverValue(props.data)
      for (const [field, permission] of Object.entries(props.perms ?? {})) {
        if (permission === 'NONE') api.hidden(true, field)
        if (permission === 'READ') api.disabled(true, field)
      }
      if (typeof api.validate !== 'function' || typeof api.formData !== 'function') return invalid()
      ready.value = true
    } catch {
      invalid()
    }
  })

  defineExpose({
    ready,
    generation: () => props.generation,
    getFormData: () => {
      if (!ready.value || !fApi.value) throw new Error('Form not ready')
      return fApi.value.formData()
    },
    validate: async () => {
      const api = fApi.value
      if (!ready.value || !api || (await api.validate()) === false || api !== fApi.value) {
        throw new Error('Invalid form')
      }
    }
  })
</script>
