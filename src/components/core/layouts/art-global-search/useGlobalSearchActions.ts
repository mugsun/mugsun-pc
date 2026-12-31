import { computed, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useSettingStore } from '@/store/modules/setting'
import { useUserStore } from '@/store/modules/user'
import { themeAnimation } from '@/utils/ui/animation'
import { mittBus } from '@/utils/sys'

export interface PaletteAction {
  id: string
  icon: string
  title: string
  subtitle?: string
  keywords: string[]
  core?: boolean
  restoreFocusOnRun?: boolean
  run: () => void
}

function openShortcuts() {
  void nextTick(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: '?',
        shiftKey: true,
        code: 'Slash',
        bubbles: true,
        cancelable: true
      })
    )
  })
}

const uiPreference = /^(?:sys-v[^-]+-(?:table|worktab)|art-table-density|mugsun-ui-)/
const sessionKey = /(?:auth|token|session|credential|password)/i

export function useGlobalSearchActions(
  homePath: Readonly<{ value: string }>,
  toggleLanguage: () => void
) {
  const { t } = useI18n()
  const router = useRouter()
  const userStore = useUserStore()
  const { isDark } = storeToRefs(useSettingStore())

  function clearUiCache() {
    userStore.setSearchHistory([])
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i)
        if (key && uiPreference.test(key) && !sessionKey.test(key)) localStorage.removeItem(key)
      }
      ElMessage.success(t('c5ShellUx.search.cacheCleared'))
    } catch {
      ElMessage.warning(t('c5ShellUx.search.cacheUnavailable'))
    }
  }

  const allActions = computed<PaletteAction[]>(() => [
    {
      id: 'toggle-theme',
      icon: isDark.value ? 'ri:sun-fill' : 'ri:moon-line',
      title: isDark.value
        ? t('search.action.toggleThemeLight')
        : t('search.action.toggleThemeDark'),
      keywords: [
        '主题',
        '亮色',
        '暗色',
        '深色',
        '浅色',
        '夜间',
        '日间',
        '切换主题',
        'theme',
        'dark',
        'light',
        'mode',
        'toggle theme'
      ],
      core: true,
      restoreFocusOnRun: true,
      run: () => themeAnimation(undefined)
    },
    {
      id: 'toggle-language',
      icon: 'ri:translate-2',
      title: t('search.action.toggleLanguage'),
      keywords: [
        '语言',
        '中文',
        '英文',
        '切换语言',
        '国际化',
        '简体中文',
        'language',
        'lang',
        'english',
        'chinese',
        'zh',
        'en',
        'i18n',
        'locale'
      ],
      core: false,
      run: toggleLanguage
    },
    {
      id: 'lock-screen',
      icon: 'ri:lock-line',
      title: t('search.action.lockScreen'),
      keywords: ['锁屏', '锁定', '锁定屏幕', '离开', 'lock', 'lock screen', 'lockscreen', 'screen'],
      core: true,
      run: () => mittBus.emit('openLockScreen')
    },
    {
      id: 'open-settings',
      icon: 'ri:settings-3-line',
      title: t('search.action.openSettings'),
      keywords: [
        '设置',
        '系统设置',
        '偏好',
        '配置',
        '外观',
        '布局',
        'setting',
        'settings',
        'preferences',
        'config'
      ],
      core: true,
      run: () => mittBus.emit('openSetting')
    },
    {
      id: 'go-home',
      icon: 'ri:home-line',
      title: t('search.action.goHome'),
      keywords: [
        '工作台',
        '首页',
        '主页',
        '仪表盘',
        '返回工作台',
        'home',
        'workbench',
        'dashboard',
        'console'
      ],
      core: true,
      run: () => {
        router.push(homePath.value || '/')
      }
    },
    {
      id: 'clear-ui-cache',
      icon: 'ri:delete-bin-line',
      title: t('c5ShellUx.search.clearCache'),
      keywords: ['缓存', '清除', '清空', '清理', '历史', 'cache', 'clear', 'history', 'reset'],
      restoreFocusOnRun: true,
      run: clearUiCache
    },
    {
      id: 'open-shortcuts',
      icon: 'ri:question-line',
      title: t('c5ShellUx.search.openShortcuts'),
      keywords: ['快捷键', '速查', '键盘', '帮助', 'shortcuts', 'keyboard', 'help', '?'],
      run: openShortcuts
    }
  ])

  return function matchActions(query: string, commandMode: boolean) {
    if (!query) return allActions.value.filter((action) => commandMode || action.core)
    const tokens = query.toLowerCase().split(/\s+/)
    return allActions.value.filter((action) => {
      const haystack = [action.title, ...action.keywords].join(' ').toLowerCase()
      return tokens.every((token) => haystack.includes(token))
    })
  }
}
