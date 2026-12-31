import { h } from 'vue'
import { addIcon } from '@iconify/vue'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

// The shared offline icon set has a plus, but no matching minus.
addIcon('flow:minus', {
  width: 24,
  height: 24,
  body: '<path fill="currentColor" d="M5 11h14v2H5z"/>'
})
export const Minus = () => h(ArtSvgIcon, { icon: 'flow:minus' })
export const Plus = () => h(ArtSvgIcon, { icon: 'ri:add-line' })
