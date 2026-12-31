<template>
  <ul class="donut-breakdown">
    <li v-for="item in userStatusBreakdown" :key="item.key" class="donut-breakdown__item">
      <div class="donut-breakdown__top">
        <span class="donut-breakdown__label">
          <span
            class="donut-breakdown__dot"
            :style="{ backgroundColor: item.color }"
            aria-hidden="true"
          ></span>
          {{ item.label }}
        </span>
        <span class="donut-breakdown__val tabular-nums">
          <strong>{{ item.value }}</strong>
          <span class="donut-breakdown__pct">{{ item.percent }}%</span>
        </span>
      </div>
      <div class="donut-breakdown__track" aria-hidden="true">
        <span
          class="donut-breakdown__fill"
          :style="{ width: `${item.percent}%`, backgroundColor: item.color }"
        ></span>
      </div>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import type { NormalizedStatusItem } from '../workbenchUtils'
  defineProps<{
    userStatusBreakdown: Array<NormalizedStatusItem & { label: string; color: string }>
  }>()
</script>

<style lang="scss" scoped>
  .console-page {
    .donut-breakdown {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 14px;
      justify-content: center;
      min-width: 0;
      padding: 0;
      margin: 0;
      list-style: none;

      &__item {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      &__top {
        display: flex;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        font-size: 13px;
      }

      &__label {
        display: inline-flex;
        gap: 7px;
        align-items: center;
        color: var(--art-gray-700);
      }

      &__dot {
        flex-shrink: 0;
        width: 8px;
        height: 8px;
        border-radius: 999px;
      }

      &__val {
        display: inline-flex;
        gap: 6px;
        align-items: baseline;
        color: var(--art-gray-900);
      }

      &__pct {
        min-width: 34px;
        font-size: 12px;
        color: var(--art-gray-500);
        text-align: right;
      }

      &__track {
        height: 4px;
        overflow: hidden;
        background: var(--art-gray-200);
        border-radius: 999px;
      }

      &__fill {
        display: block;
        height: 100%;
        border-radius: 999px;
        transition: width 0.35s ease;
      }
    }
  }
</style>
