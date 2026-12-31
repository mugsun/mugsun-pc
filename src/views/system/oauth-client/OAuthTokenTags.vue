<template>
  <div class="oauth-grant-tags">
    <span v-if="!tokens.all.length">—</span>
    <ElTag
      v-for="token in tokens.visible"
      :key="token.text"
      :type="token.type"
      size="small"
      :title="token.text"
    >
      {{ label ? label(token.text) : token.text }}
    </ElTag>
    <ElTooltip v-if="tokens.overflow" :content="tokens.all.join(', ')" placement="top">
      <ElTag type="info" size="small" tabindex="0" :aria-label="tokens.all.join(', ')">
        {{ tokens.summary }}
      </ElTag>
    </ElTooltip>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { parseOAuthTokens, type OAuthKind, type OAuthList } from './oauthHelpers'

  const props = defineProps<{
    value?: OAuthList
    kind: OAuthKind
    limit?: number
    label?: (token: string) => string
  }>()
  const tokens = computed(() => parseOAuthTokens(props.value, props.kind, props.limit))
</script>

<style scoped>
  .oauth-grant-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    min-width: 0;
  }

  .oauth-grant-tags .el-tag {
    max-width: 100%;
  }

  .oauth-grant-tags :deep(.el-tag__content) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
