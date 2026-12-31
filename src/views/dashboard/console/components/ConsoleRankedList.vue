<template>
  <ul class="ranked-list" data-test="ranked-dist-list">
    <li v-for="bar in activeRankedBars" :key="bar.key" class="ranked-row">
      <div class="ranked-row__head">
        <span class="ranked-row__name-wrap">
          <span class="ranked-badge" :class="{ 'is-top': bar.rank <= 3 }">{{ bar.rank }}</span>
          <span class="ranked-row__name" :title="bar.name">{{ bar.name }}</span>
        </span>
        <span class="ranked-row__metric tabular-nums">
          <strong>{{ bar.value }}</strong>
          <span class="ranked-row__pct">{{ bar.sharePercent }}%</span>
        </span>
      </div>
      <div class="ranked-track" aria-hidden="true">
        <span
          class="ranked-track__fill"
          :class="{ 'is-primary': bar.rank === 1 }"
          :style="{ width: `${bar.barPercent}%` }"
        ></span>
      </div>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import type { RankedBarItem } from '../workbenchUtils'
  defineProps<{ activeRankedBars: RankedBarItem[] }>()
</script>

<style lang="scss" scoped>
  .console-page {
    // 横向排名进度条
    .ranked-list {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 11px;
      justify-content: center;
      min-height: 176px;
      padding: 0;
      margin: 0;
      list-style: none;
    }

    .ranked-row {
      display: flex;
      flex-direction: column;
      gap: 5px;

      &__head {
        display: flex;
        gap: 10px;
        align-items: center;
        justify-content: space-between;
        min-width: 0;
        font-size: 12.5px;
      }

      &__name-wrap {
        display: inline-flex;
        flex: 1;
        gap: 7px;
        align-items: center;
        min-width: 0;
      }

      &__name {
        overflow: hidden;
        text-overflow: ellipsis;
        font-weight: 500;
        color: var(--art-gray-800);
        white-space: nowrap;
      }

      &__metric {
        display: inline-flex;
        flex-shrink: 0;
        gap: 6px;
        align-items: baseline;
        color: var(--art-gray-900);
      }

      &__pct {
        min-width: 34px;
        font-size: 11.5px;
        color: var(--art-gray-500);
        text-align: right;
      }
    }

    .ranked-badge {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-500);
      background: var(--art-surface-subtle);
      border-radius: 5px;

      &.is-top {
        color: var(--art-primary-text);
        background: color-mix(in srgb, var(--el-color-primary) 11%, transparent);
      }
    }

    .ranked-track {
      height: 6px;
      overflow: hidden;
      background: var(--art-gray-200);
      border-radius: 999px;

      &__fill {
        display: block;
        height: 100%;
        background: color-mix(
          in srgb,
          var(--el-color-primary) 65%,
          var(--el-text-color-placeholder)
        );
        border-radius: 999px;
        transition: width 0.35s ease;

        &.is-primary {
          background: linear-gradient(
            90deg,
            var(--el-color-primary),
            var(--el-color-primary-light-3)
          );
        }
      }
    }
  }

  html.dark .console-page {
    .ranked-track__fill.is-primary {
      background: linear-gradient(
        90deg,
        color-mix(in srgb, var(--el-color-primary) 85%, var(--el-color-white)),
        color-mix(in srgb, var(--el-color-primary) 60%, var(--el-color-white))
      );
    }
  }
</style>
