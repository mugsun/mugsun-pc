<template>
  <div class="flex-cb mb-4 last:mb-2" :class="{ 'mobile-hide': config.mobileHide }">
    <span class="text-sm">{{ config.label }}</span>

    <!-- 开关类型 -->
    <ElSwitch
      v-if="config.type === 'switch'"
      :model-value="modelValue === true"
      @change="handleChange"
    />

    <!-- 数字输入类型 -->
    <ElInputNumber
      v-else-if="config.type === 'input-number'"
      :model-value="typeof modelValue === 'number' ? modelValue : undefined"
      :min="config.min"
      :max="config.max"
      :step="config.step"
      :style="config.style"
      :controls-position="config.controlsPosition"
      @change="handleChange"
    />

    <!-- 选择器类型 -->
    <ElSelect
      v-else-if="config.type === 'select'"
      :model-value="modelValue"
      :style="config.style"
      @change="handleChange"
    >
      <ElOption
        v-for="option in normalizedOptions"
        :key="option.value"
        :label="option.label"
        :value="option.value"
      />
    </ElSelect>
  </div>
</template>

<script setup lang="ts">
  import { computed, unref, type ComputedRef } from 'vue'

  type SettingOption = { value: string | number; label: string }
  export type SettingValue = SettingOption['value'] | boolean

  interface SettingItemConfig {
    key: string
    label: string
    type: 'switch' | 'input-number' | 'select'
    handler: string
    mobileHide?: boolean
    min?: number
    max?: number
    step?: number
    style?: Record<string, string>
    controlsPosition?: '' | 'right'
    options?: SettingOption[] | ComputedRef<SettingOption[]>
  }

  interface Props {
    config: SettingItemConfig
    modelValue: SettingValue | null
  }

  interface Emits {
    (e: 'change', value: SettingValue): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  // 标准化选项，处理computed和普通数组
  const normalizedOptions = computed(() => {
    try {
      const options = unref(props.config.options)
      return Array.isArray(options) ? options : []
    } catch (error) {
      console.warn('Error processing options for config:', props.config.key, error)
      return []
    }
  })

  const handleChange = (value: unknown) => {
    const { type, min, max } = props.config
    if (type === 'switch' && typeof value === 'boolean') {
      emit('change', value)
    } else if (type === 'input-number' && typeof value === 'number' && Number.isFinite(value)) {
      if ((min !== undefined && value < min) || (max !== undefined && value > max)) return
      emit('change', value)
    } else if (type === 'select') {
      const option = normalizedOptions.value.find((item) => item.value === value)
      if (option) emit('change', option.value)
    }
  }
</script>

<style lang="scss" scoped>
  @media screen and (width <= 768px) {
    .mobile-hide {
      display: none !important;
    }
  }
</style>
