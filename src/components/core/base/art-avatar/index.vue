<!-- 现代企业级头像组件：有真实头像显示图片，缺省或模板占位图优雅降级为确定性配色 Monogram 首字母头像 -->
<template>
  <span
    class="art-avatar"
    :class="{ 'is-clickable': clickable }"
    :style="avatarStyle"
    role="img"
    data-testid="user-avatar"
    :aria-label="displayName"
  >
    <img
      v-if="validSrc"
      :src="validSrc"
      :alt="displayName"
      class="art-avatar__img"
      @error="imgFailed = true"
    />
    <span v-else class="art-avatar__initials">{{ initials }}</span>
  </span>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { resolveAvatarUrl } from '@/utils/avatar'

  defineOptions({ name: 'ArtAvatar' })

  const props = withDefaults(
    defineProps<{
      src?: string | null
      name?: string | null
      size?: number
      clickable?: boolean
    }>(),
    {
      src: '',
      name: 'Admin',
      size: 32,
      clickable: false
    }
  )

  const imgFailed = ref(false)
  watch(
    () => props.src,
    () => {
      imgFailed.value = false
    }
  )

  const validSrc = computed(() => {
    if (imgFailed.value) return ''
    const raw = (props.src || '').trim()
    if (!raw) return ''
    // 排除旧模板遗留默认占位图路径，确保使用现代 Monogram 头像
    if (/\/avatar\.webp(\?|$)/i.test(raw)) return ''
    return resolveAvatarUrl(raw, '')
  })

  const displayName = computed(() => (props.name || 'M').trim() || 'M')

  const initials = computed(() => {
    const s = displayName.value
    // 中文名取后两位或首位；英文取首字母或两词首字母
    if (/[\u4e00-\u9fa5]/.test(s)) {
      return s.slice(0, 1)
    }
    const parts = s.split(/[\s._-]+/).filter(Boolean)
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase()
    }
    return s.slice(0, 2).toUpperCase()
  })

  // 克制的企业级头像色盘（WCAG AA 白字对比度达标）
  const PALETTE = [
    '#2B5AE0',
    '#0E7A56',
    '#4F46E5',
    '#0F766E',
    '#B45309',
    '#7C3AED',
    '#1D4ED8',
    '#0369A1'
  ]

  const bgColor = computed(() => {
    let hash = 0
    for (let i = 0; i < displayName.value.length; i++) {
      hash = (hash * 31 + displayName.value.charCodeAt(i)) >>> 0
    }
    return PALETTE[hash % PALETTE.length]
  })

  const avatarStyle = computed(() => ({
    width: `${props.size}px`,
    height: `${props.size}px`,
    fontSize: `${Math.max(11, Math.round(props.size * 0.42))}px`,
    backgroundColor: validSrc.value ? 'var(--art-surface-subtle)' : bgColor.value
  }))
</script>

<style lang="scss" scoped>
  .art-avatar {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    font-weight: 600;
    color: #fff;
    letter-spacing: 0.02em;
    user-select: none;
    border-radius: 999px;
    box-shadow: inset 0 0 0 1px rgb(15 23 42 / 8%);

    &.is-clickable {
      cursor: pointer;
    }

    &__img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    &__initials {
      line-height: 1;
    }
  }
</style>
