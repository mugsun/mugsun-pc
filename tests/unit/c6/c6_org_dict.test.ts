import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import zh from '@/locales/langs/zh.json'
import en from '@/locales/langs/en.json'
import { showOneTimeCredentials } from '@/utils/security/oneTimePassword'
import {
  buildDeptUserCounts,
  userImpactPreview,
  wouldDisableSelf
} from '@/views/system/user/userOrgTreeUtils'
import { useUserBatchActions } from '@/views/system/user/useUserBatchActions'
import {
  analyzeDeptDeleteImpact,
  analyzePostDeleteImpact,
  collectExpandedKeysByLevel,
  filterDeptTreeWithAncestors,
  selectedDeptRoots,
  type DeptNode
} from '@/views/system/dept/deptTreeUtils'
import {
  copyDictCode,
  dictPreviewLabel,
  dictSiblings,
  findDuplicateDictEntry,
  normalizeTagType
} from '@/views/system/dict/dictUtils'
import {
  buildRegionAncestry,
  inferRegionLevel,
  splitHighlightSegments,
  validateRegionCode
} from '@/views/system/region/regionCodeUtils'

const actions = vi.hoisted(() => ({
  confirm: vi.fn<() => Promise<boolean>>(),
  update: vi.fn<(id: ApiId, status: number) => Promise<void>>()
}))
vi.mock('@/api/user', () => ({ updateUserStatus: actions.update }))
vi.mock('@/store/modules/user', () => ({ useUserStore: () => ({ getUserInfo: { userId: 'u1' } }) }))
vi.mock('@/utils/ui/confirmDanger', () => ({ confirmDangerAction: actions.confirm }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))

const source = (file: string) => readFileSync('src/views/system/' + file, 'utf8')

afterEach(() => {
  vi.unstubAllGlobals()
  ElMessage.closeAll()
})

describe('department navigation and dependency checks', () => {
  const leaf = { id: 'd4', deptName: 'v1', fullName: 's1', userCount: 0 }
  const branch = { id: 'd3', deptName: 'v2', memberCount: '2', children: [leaf] }
  const parent = { id: 'd2', deptName: 'v3', userCount: 1, children: [branch] }
  const tree: DeptNode[] = [
    {
      id: 'd1',
      deptName: 'v4',
      userCount: 3,
      children: [parent, { id: 'd5', deptName: 'v5' }]
    }
  ]

  it('preserves the entire matching path and leaves sibling branches untouched on reset', () => {
    const match = filterDeptTreeWithAncestors(tree, ' V1 ')
    expect(match).toEqual([{ ...tree[0], children: [parent] }])
    expect(filterDeptTreeWithAncestors(tree, '', ' S1 ')).toEqual(match)
    expect(filterDeptTreeWithAncestors(tree, '  ')[0].children).toHaveLength(2)
    expect(filterDeptTreeWithAncestors(tree, 's2')).toEqual([])
  })

  it('expands only branches at the requested depth', () => {
    const levels = [1, 2, 'all'] as const
    expect(levels.map((level) => collectExpandedKeysByLevel(tree, level))).toEqual([
      ['d1'],
      ['d1', 'd2'],
      ['d1', 'd2', 'd3']
    ])
    expect(collectExpandedKeysByLevel([leaf], 'all')).toEqual([])
    expect(collectExpandedKeysByLevel([], 1)).toEqual([])
  })

  it('prefers direct backend counts, including zero, and marks partial rollups', () => {
    const counts = buildDeptUserCounts(
      [{ id: 1, userCount: '2', children: [{ id: 2, memberCount: 0 }, { id: 3 }] }],
      [{ deptId: 1 }, { deptId: 2 }, { deptId: 3 }, { deptId: 3 }, {}]
    )
    expect(Object.fromEntries(counts)).toEqual({
      1: { count: 4, partial: true },
      2: { count: 0, partial: false },
      3: { count: 2, partial: true }
    })
    expect(buildDeptUserCounts(tree, []).get('d2')).toEqual({ count: 3, partial: false })
  })

  it('computes impact on the unfiltered tree and avoids double-counting selected children', () => {
    expect(selectedDeptRoots(tree, new Set(['d1', 'd4']))).toEqual(tree)
    expect(analyzeDeptDeleteImpact(tree[0])).toEqual({
      descendantCount: 4,
      descendantNames: ['v3', 'v2', 'v1', 'v5'],
      memberCount: 6,
      unknownCount: 1
    })
    expect(analyzeDeptDeleteImpact(leaf)).toEqual({
      descendantCount: 0,
      descendantNames: [],
      memberCount: 0,
      unknownCount: 0
    })
  })

  it('keeps post codes, assigned counts and unknown counts distinct', () => {
    expect(
      analyzePostDeleteImpact([
        { id: 1, postName: 'p1', postCode: 's1', assignedUserCount: 2 },
        { id: 2, postName: 'p2', userCount: 0, memberCount: 1 },
        { id: 'p3', memberCount: -1 }
      ])
    ).toEqual([
      { name: 'p1 / s1', memberCount: 2 },
      { name: 'p2', memberCount: 0 },
      { name: 'p3', memberCount: undefined }
    ])
  })
})

describe('user status and role targets', () => {
  const rows = [
    { id: 'u1', username: 's1', realName: 'v1', status: 1 },
    { id: 'u2', username: 's2', nickname: 'v2', status: 1 }
  ]

  it('formats the confirmed account list, retaining the exact total when truncated', () => {
    expect(userImpactPreview(rows)).toEqual({
      count: 2,
      names: ['s1 (v1)', 's2 (v2)'],
      remaining: 0
    })
    expect(userImpactPreview([...rows, { id: 'u3' }], 1)).toEqual({
      count: 3,
      names: ['s1 (v1)'],
      remaining: 2
    })
  })

  it('blocks self-disable for single and mixed targets across numeric and string IDs', () => {
    expect(wouldDisableSelf([{ id: 1 }], '1', 0)).toBe(true)
    expect(wouldDisableSelf(rows, 'u2', 0)).toBe(true)
    expect(wouldDisableSelf(rows, 'u1', 1)).toBe(false)
    expect(wouldDisableSelf(rows, 'u3', 0)).toBe(false)
  })

  it('blocks before confirmation, respects cancellation and sends only the approved update', async () => {
    let batch!: ReturnType<typeof useUserBatchActions>
    const app = createApp({
      setup() {
        batch = useUserBatchActions()
        return () => null
      }
    })
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { c6OrgDict: en.c6OrgDict, common: en.common } }
      })
    )
    app.mount(document.createElement('div'))
    const warn = vi.spyOn(ElMessage, 'warning')
    try {
      await batch.changeStatus([rows[0]], 0)
      await batch.changeStatus(rows, 0)
      expect(warn).toHaveBeenCalledTimes(2)
      expect(actions.confirm).not.toHaveBeenCalled()
      actions.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      await batch.changeStatus([rows[1]], 0)
      expect(actions.update).not.toHaveBeenCalled()
      await batch.changeStatus([rows[1]], 0)
      expect(actions.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('s2 (v2)'),
          expectedText: 's2'
        })
      )
      expect(actions.update.mock.calls).toEqual([['u2', 0]])
    } finally {
      app.unmount()
    }
  })

  it('retains the credential entry points and the drawer color invariant', () => {
    const page = source('user/index.vue')
    expect(page.trimEnd().split('\n').length).toBeLessThan(550)
    expect(page.match(/await showOneTimeCredentials\(/g)).toHaveLength(2)
    expect(source('user/modules/EffectivePermissionDrawer.vue')).not.toMatch(/#[0-9a-fA-F]{3,8}/)
  })

  it('masks the actual credential panel and every value for both replay systems', async () => {
    const done = showOneTimeCredentials({
      title: 's1',
      tip: 's2',
      items: [
        { label: 'r1', value: 'v1' },
        { label: 'r2', value: 'v2' }
      ]
    })
    await nextTick()
    const panel = document.querySelector('.otp-box')
    try {
      expect(panel?.matches('.rr-block[data-track-mask]')).toBe(true)
      expect(
        Array.from(
          panel?.querySelectorAll('code') ?? [],
          (node) => node.matches('.rr-block[data-track-mask]') && node.textContent
        )
      ).toEqual(['v1', 'v2'])
    } finally {
      panel
        ?.closest('.el-message-box')
        ?.querySelector<HTMLButtonElement>('.el-message-box__btns button')
        ?.click()
      if (panel) await done
    }
  })
})

describe('system and business dictionary editor', () => {
  const roots = [
    { id: 'd1', code: 'r1', children: [{ id: 1, dictKey: 's1', dictValue: 'v1' }] },
    { id: 'd2', code: 'r2', children: [{ id: 2, dictKey: 's2', dictValue: 'v2' }] }
  ]
  const siblings = dictSiblings(roots, 'd1')
  it('rejects case and whitespace variants of sibling keys, values and root codes', () => {
    expect(findDuplicateDictEntry(siblings, { parentId: 'd1', dictKey: ' S1 ' })).toBe('dictKey')
    expect(findDuplicateDictEntry(siblings, { parentId: 'd1', dictValue: ' V1 ' })).toBe(
      'dictValue'
    )
    expect(findDuplicateDictEntry(roots, { parentId: 0, code: ' R1 ' })).toBe('code')
  })
  it('excludes the edited ID and isolates parent groups', () => {
    const candidate = { parentId: 'd1', dictKey: 's1', dictValue: 'v1' }
    expect(findDuplicateDictEntry(siblings, candidate, '1')).toBeUndefined()
    expect(
      findDuplicateDictEntry(dictSiblings(roots, 'd2'), { ...candidate, parentId: 'd2' })
    ).toBeUndefined()
  })
  it('normalizes tag styles and previews a label even before typing', () => {
    const types = ['primary', 'success', 'warning', 'danger', 'info']
    expect(types.map(normalizeTagType)).toEqual(types)
    expect([' SUCCESS ', '', 's1', null].map(normalizeTagType)).toEqual([
      'success',
      'info',
      'info',
      'info'
    ])
    expect([' v1 ', ' ', undefined].map((value) => dictPreviewLabel(value, 's1'))).toEqual([
      'v1',
      's1',
      's1'
    ])
  })
  it('copies the exact code via the clipboard API and ignores blanks', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await copyDictCode('r1')).toBe(true)
    await copyDictCode(' ')
    expect(writeText.mock.calls).toEqual([['r1']])
  })
  it('falls back after clipboard rejection and cleans up the temporary textarea', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('s1')) }
    })
    const previous = Object.getOwnPropertyDescriptor(document, 'execCommand')
    const command = vi.fn(
      (name: string) =>
        name === 'copy' &&
        document.querySelector<HTMLTextAreaElement>('textarea.rr-block[data-track-mask]')?.value ===
          'r1'
    )
    Object.defineProperty(document, 'execCommand', { configurable: true, value: command })
    try {
      expect(await copyDictCode('r1')).toBe(true)
      expect(document.querySelector('textarea')).toBeNull()
    } finally {
      if (previous) Object.defineProperty(document, 'execCommand', previous)
      else Reflect.deleteProperty(document, 'execCommand')
    }
  })
})

describe('region codes and navigation', () => {
  const codes = ['11', '1101', '110101', '110101001', '110101001001']
  it('infers the five supported division levels and validates each parent step', () => {
    expect(codes.map(inferRegionLevel)).toEqual([1, 2, 3, 4, 5])
    expect(codes.every((code, i) => validateRegionCode(code, codes[i - 1] ?? '0'))).toBe(true)
    expect(
      ['1', '110', '11010', '1101010', '11s1', '00', '99', '83', ''].filter((code) =>
        validateRegionCode(code)
      )
    ).toEqual([])
    expect([
      validateRegionCode('1101', '12'),
      validateRegionCode('110101', '11'),
      validateRegionCode('1101', '0')
    ]).toEqual([false, false, false])
  })
  it('builds breadcrumbs for flat lazy batches and nested data, including roots and missing codes', () => {
    const flat = codes.map((code, i) => ({ code, parentCode: codes[i - 1] ?? '0' }))
    const tree = [{ code: '11', children: [{ code: '1101' }] }]
    expect(buildRegionAncestry(flat, '110101001001').map((node) => node.code)).toEqual(codes)
    expect(buildRegionAncestry(tree, '1101').map((node) => node.code)).toEqual(['11', '1101'])
    expect(buildRegionAncestry(tree, '11')).toEqual(tree)
    expect(buildRegionAncestry(tree, '12')).toEqual([])
  })
  it('preserves original case and treats search punctuation literally', () => {
    expect(splitHighlightSegments('V1s1v1', 'v1')).toEqual([
      { text: 'V1', matched: true },
      { text: 's1', matched: false },
      { text: 'v1', matched: true }
    ])
    expect(['(', '[', '+'].map((q) => splitHighlightSegments('s1' + q, q))).toEqual(
      ['(', '[', '+'].map((text) => [
        { text: 's1', matched: false },
        { text, matched: true }
      ])
    )
    expect(splitHighlightSegments('v1', '')).toEqual([{ text: 'v1', matched: false }])
    expect(source('region/index.vue')).not.toMatch(/\bv[-]html\b/)
  })
})

function localeShape(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix + (node.match(/\{\w+\}/g) ?? []).sort().join('')]
  if (!node || typeof node !== 'object' || Array.isArray(node)) throw new TypeError(prefix)
  return Object.entries(node)
    .flatMap(([key, value]) => localeShape(value, prefix + '.' + key))
    .sort()
}

it('keeps locale keys and interpolation parameters aligned with English free of CJK', () => {
  expect(localeShape(en.c6OrgDict)).toEqual(localeShape(zh.c6OrgDict))
  expect(JSON.stringify(en.c6OrgDict)).not.toMatch(/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u)
})
