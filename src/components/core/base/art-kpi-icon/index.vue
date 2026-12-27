<!-- KPI 双色几何矢量图标：亮/暗双模式自适应 -->
<template>
  <span class="art-kpi-icon" :style="iconStyle" aria-hidden="true">
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      class="art-kpi-icon__svg"
    >
      <!-- 工作台：用户数 -->
      <template v-if="name === 'users'">
        <circle cx="9.5" cy="8.5" r="3.25" fill="currentColor" fill-opacity="0.16" />
        <path
          d="M3.5 19c0-2.9 2.6-4.75 6-4.75s6 1.85 6 4.75"
          fill="currentColor"
          fill-opacity="0.12"
        />
        <circle cx="9.5" cy="8.5" r="3.25" stroke="currentColor" stroke-width="1.65" />
        <path
          d="M3.5 19c0-2.9 2.6-4.75 6-4.75s6 1.85 6 4.75"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
        />
        <circle
          cx="16.8"
          cy="9.2"
          r="2.2"
          stroke="currentColor"
          stroke-width="1.5"
          opacity="0.72"
        />
        <path
          d="M17.2 14.5c2 .35 3.3 1.55 3.3 3.5"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          opacity="0.72"
        />
      </template>

      <!-- 工作台：部门数 -->
      <template v-else-if="name === 'dept'">
        <rect
          x="4"
          y="4.5"
          width="10"
          height="15.5"
          rx="2"
          fill="currentColor"
          fill-opacity="0.14"
          stroke="currentColor"
          stroke-width="1.65"
        />
        <path
          d="M14 10h4.5A1.5 1.5 0 0 1 20 11.5V20h-6"
          fill="currentColor"
          fill-opacity="0.08"
          stroke="currentColor"
          stroke-width="1.55"
          stroke-linejoin="round"
        />
        <path
          d="M7.5 8.5h3M7.5 12h3M7.5 15.5h3M16.5 13.5h1M16.5 16.5h1M3 20h18"
          stroke="currentColor"
          stroke-width="1.55"
          stroke-linecap="round"
        />
      </template>

      <!-- 工作台：角色数 -->
      <template v-else-if="name === 'role'">
        <path
          d="M12 3.2 19 6v5.4c0 4.55-2.95 7.7-7 9.4-4.05-1.7-7-4.85-7-9.4V6l7-2.8Z"
          fill="currentColor"
          fill-opacity="0.14"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linejoin="round"
        />
        <circle cx="12" cy="10.2" r="1.75" stroke="currentColor" stroke-width="1.55" />
        <path d="M12 12v3.2" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
      </template>

      <!-- 工作台：我的待办 -->
      <template v-else-if="name === 'todo'">
        <rect
          x="4.5"
          y="4.5"
          width="15"
          height="16"
          rx="2.5"
          fill="currentColor"
          fill-opacity="0.12"
          stroke="currentColor"
          stroke-width="1.65"
        />
        <path
          d="M9 3.5h6a1 1 0 0 1 1 1V6H8V4.5a1 1 0 0 1 1-1Z"
          fill="currentColor"
          fill-opacity="0.24"
          stroke="currentColor"
          stroke-width="1.45"
        />
        <path
          d="m8.2 11.4 1.4 1.4 2.8-2.8M14 11.5h2.5M8.5 16h8"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </template>

      <!-- 埋点：浏览量 PV -->
      <template v-else-if="name === 'pv'">
        <path
          d="M2.5 12S6.2 6.5 12 6.5 21.5 12 21.5 12 17.8 17.5 12 17.5 2.5 12 2.5 12Z"
          fill="currentColor"
          fill-opacity="0.13"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linejoin="round"
        />
        <circle
          cx="12"
          cy="12"
          r="2.8"
          fill="currentColor"
          fill-opacity="0.22"
          stroke="currentColor"
          stroke-width="1.65"
        />
      </template>

      <!-- 埋点：访客数 UV -->
      <template v-else-if="name === 'uv'">
        <circle
          cx="12"
          cy="8.5"
          r="3.5"
          fill="currentColor"
          fill-opacity="0.18"
          stroke="currentColor"
          stroke-width="1.65"
        />
        <path
          d="M5 19.2c0-3.1 3.1-5.2 7-5.2s7 2.1 7 5.2"
          fill="currentColor"
          fill-opacity="0.12"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
        />
      </template>

      <!-- 埋点：会话数 -->
      <template v-else-if="name === 'session'">
        <path
          d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H9.8L6 19.2V16H7a2.5 2.5 0 0 1-2.5-2.5v-7Z"
          fill="currentColor"
          fill-opacity="0.14"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linejoin="round"
        />
        <circle cx="9.2" cy="10" r="1" fill="currentColor" />
        <circle cx="12" cy="10" r="1" fill="currentColor" />
        <circle cx="14.8" cy="10" r="1" fill="currentColor" />
      </template>

      <!-- 埋点：事件数 -->
      <template v-else-if="name === 'event'">
        <path
          d="M13.2 3.2 5.5 13h5.6l-.8 7.8L18.5 11h-5.6l.3-7.8Z"
          fill="currentColor"
          fill-opacity="0.18"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linejoin="round"
        />
      </template>

      <!-- 埋点：平均会话时长 -->
      <template v-else-if="name === 'duration'">
        <circle
          cx="12"
          cy="12.5"
          r="7.2"
          fill="currentColor"
          fill-opacity="0.13"
          stroke="currentColor"
          stroke-width="1.65"
        />
        <path
          d="M9.5 3h5M12 8.5v4l2.8 1.6"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </template>

      <!-- 埋点：跳出率 -->
      <template v-else>
        <path
          d="M10.5 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4"
          fill="currentColor"
          fill-opacity="0.1"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
        />
        <path
          d="M15.2 8.2 19.5 12l-4.3 3.8M19 12H9.5"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </template>
    </svg>
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'

  defineOptions({ name: 'ArtKpiIcon' })

  export type KpiIconName =
    | 'users'
    | 'dept'
    | 'role'
    | 'todo'
    | 'pv'
    | 'uv'
    | 'session'
    | 'event'
    | 'duration'
    | 'bounce'

  interface Props {
    name: KpiIconName
    tint?: string
  }

  const props = withDefaults(defineProps<Props>(), {
    tint: 'var(--el-color-primary)'
  })

  const iconStyle = computed(() => ({
    '--kpi-tint': props.tint
  }))
</script>

<style lang="scss" scoped>
  .art-kpi-icon {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--kpi-tint);
    background: color-mix(in srgb, var(--kpi-tint) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--kpi-tint) 18%, transparent);
    border-radius: 8px;
    transition:
      background-color 0.2s ease,
      border-color 0.2s ease,
      transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);

    &__svg {
      width: 20px;
      height: 20px;
    }
  }

  html.dark .art-kpi-icon {
    background: color-mix(in srgb, var(--kpi-tint) 15%, transparent);
    border-color: color-mix(in srgb, var(--kpi-tint) 26%, transparent);
  }
</style>
