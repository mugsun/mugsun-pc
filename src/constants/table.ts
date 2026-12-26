/**
 * 全局企业级表格列宽与单元格格式化预设（1366×768 零表头换行 / 零时间列折行基准）
 */
import type { ColumnOption } from '@/types'

export const COL_WIDTH = {
  /** 多选框列 */
  SELECTION: 48,
  /** 序号列（>= 64px，保证中文「序号」在 1366×768 下绝不竖向折行） */
  INDEX: 64,
  /** 完整日期时间列 YYYY-MM-DD HH:mm:ss（配 tabular-nums 严格单行） */
  DATETIME: 176,
  /** 纯日期列 YYYY-MM-DD */
  DATE: 116,
  /** 状态徽章列 */
  STATUS: 96,
  /** HTTP 请求方式徽章列 */
  METHOD: 88,
  /** 耗时(ms) / 数值列 */
  DURATION: 100,
  /** IP 地址列（等宽字体 + 溢出提示） */
  IP: 148,
  /** 手机号列 */
  PHONE: 132,
  /** 操作人/姓名列 */
  USER: 116,
  /** 单操作按钮列 */
  ACTION_1: 88,
  /** 双操作按钮列（如 编辑 + 更多） */
  ACTION_2: 136,
  /** 三操作按钮列 */
  ACTION_3: 176
} as const

/** 统一空值占位符 */
export const EMPTY_CELL_TEXT = '—'

/** 统一空值格式化 */
export function formatEmptyCell(value: unknown): string {
  if (value === null || value === undefined) return EMPTY_CELL_TEXT
  const str = String(value).trim()
  return str.length ? str : EMPTY_CELL_TEXT
}

/** 统一创建序号列配置 */
export function createIndexColumn(
  label = '序号',
  overrides: Partial<ColumnOption> = {}
): ColumnOption {
  return {
    type: 'globalIndex',
    label,
    width: COL_WIDTH.INDEX,
    align: 'center',
    ...overrides
  }
}

/** 统一创建日期时间列配置（固定 176px + tabular-nums + 单行省略提示） */
export function createDateTimeColumn(
  prop: string,
  label: string,
  overrides: Partial<ColumnOption> = {}
): ColumnOption {
  return {
    prop,
    label,
    width: COL_WIDTH.DATETIME,
    showOverflowTooltip: true,
    className: 'tabular-nums',
    ...overrides
  }
}
