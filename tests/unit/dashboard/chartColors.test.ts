// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { getUserStatusColor } from '@/views/dashboard/console/workbenchUtils'

it('工作台图表使用当前主题的主色及两档中性色，重绘时重新取色', () => {
  const root = document.documentElement
  const previous = root.getAttribute('style')
  try {
    root.style.setProperty('--el-color-primary', 'rgb(18, 72, 154)')
    root.style.setProperty('--el-color-info-light-3', 'rgb(112, 128, 144)')
    root.style.setProperty('--el-color-info', 'rgb(54, 69, 79)')
    expect(getUserStatusColor('enabled', false)).toBe('rgb(18, 72, 154)')
    expect(getUserStatusColor('disabled', false)).toBe('rgb(112, 128, 144)')
    expect(getUserStatusColor('other', false)).toBe('rgb(54, 69, 79)')

    root.style.setProperty('--el-color-primary', 'rgb(135, 186, 255)')
    expect(getUserStatusColor('enabled', true)).toBe('rgb(135, 186, 255)')
  } finally {
    if (previous === null) root.removeAttribute('style')
    else root.setAttribute('style', previous)
  }
})
