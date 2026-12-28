import { describe, expect, it, vi } from 'vitest'
import {
  applyServerFieldErrors,
  extractServerFieldErrors,
  type ValidatableFormLike
} from '@/utils/http/fieldErrors'

describe('fieldErrors', () => {
  it('提取 fieldErrors 对象映射（支持 string 和 string[]）', () => {
    const errors = extractServerFieldErrors({
      code: 400,
      fieldErrors: {
        username: '用户名已存在',
        email: ['邮箱格式不正确', '次要提示'],
        empty: '   '
      }
    })
    expect(errors).toEqual({
      username: '用户名已存在',
      email: '邮箱格式不正确'
    })
  })

  it('提取 Spring BindingResult errors 数组（message / defaultMessage）', () => {
    const errors = extractServerFieldErrors({
      response: {
        data: {
          errors: [
            { field: 'phone', defaultMessage: '手机号格式错误' },
            { field: 'code', message: '编码不能为空' },
            { field: 'phone', message: '重复错误应被忽略' }
          ]
        }
      }
    })
    expect(errors).toEqual({
      phone: '手机号格式错误',
      code: '编码不能为空'
    })
  })

  it('提取 nested data.fieldErrors 与 Jakarta violations', () => {
    const errors = extractServerFieldErrors({
      data: {
        data: {
          fieldErrors: { tenantName: '租户名称重复' },
          violations: [{ propertyPath: 'accountCount', message: '必须大于等于 -1' }]
        }
      }
    })
    expect(errors).toEqual({
      tenantName: '租户名称重复',
      accountCount: '必须大于等于 -1'
    })
  })

  it('提取 errors 记录对象形态，非对象输入安全返回空对象', () => {
    expect(extractServerFieldErrors({ errors: { roleCode: '已存在' } })).toEqual({
      roleCode: '已存在'
    })
    expect(extractServerFieldErrors(null)).toEqual({})
    expect(extractServerFieldErrors('boom')).toEqual({})
    expect(extractServerFieldErrors([])).toEqual({})
  })

  it('applyServerFieldErrors 优先调用 formRef.setFieldsError 并滚动聚焦首错项', () => {
    const setFieldsError = vi.fn()
    const scrollToField = vi.fn()
    const inputEl = document.createElement('input')
    const focusSpy = vi.spyOn(inputEl, 'focus')
    const fieldEl = document.createElement('div')
    fieldEl.appendChild(inputEl)

    const formRef: ValidatableFormLike = {
      setFieldsError,
      scrollToField,
      fields: [{ prop: 'username', $el: fieldEl }, { prop: 'email' }]
    }

    const applied = applyServerFieldErrors(formRef, {
      fieldErrors: { username: '已占用', email: '无效' }
    })

    expect(applied).toEqual({ username: '已占用', email: '无效' })
    expect(setFieldsError).toHaveBeenCalledWith({ username: '已占用', email: '无效' })
    expect(scrollToField).toHaveBeenCalledWith('username')
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('无 setFieldsError 时直接写回 Element Plus fields 状态并滚动到首错项', () => {
    const fieldA = {
      prop: 'dsName',
      validateState: '',
      validateMessage: '',
      $el: document.createElement('div')
    }
    const fieldB = {
      prop: ['jdbc', 'url'],
      validateState: '',
      validateMessage: ''
    }
    const scrollIntoView = vi.fn()
    fieldA.$el.scrollIntoView = scrollIntoView

    const formRef: ValidatableFormLike = { fields: [fieldA, fieldB] }

    applyServerFieldErrors(formRef, {
      errors: [
        { field: 'dsName', message: '名称重复' },
        { field: 'jdbc.url', message: 'URL 非法' }
      ]
    })

    expect(fieldA.validateState).toBe('error')
    expect(fieldA.validateMessage).toBe('名称重复')
    expect(fieldB.validateState).toBe('error')
    expect(fieldB.validateMessage).toBe('URL 非法')
    expect(scrollIntoView).toHaveBeenCalled()
  })

  it('无字段级错误时不调用 formRef 任何方法', () => {
    const setFieldsError = vi.fn()
    const scrollToField = vi.fn()
    const applied = applyServerFieldErrors(
      { setFieldsError, scrollToField },
      { message: '服务器内部错误' }
    )
    expect(applied).toEqual({})
    expect(setFieldsError).not.toHaveBeenCalled()
    expect(scrollToField).not.toHaveBeenCalled()
    expect(applyServerFieldErrors(null, { fieldErrors: { a: 'err' } })).toEqual({ a: 'err' })
  })

  it('覆盖数组空白项、非法错误条目、嵌套字段别名与 DOM 回退聚焦', () => {
    expect(
      extractServerFieldErrors({
        fieldErrors: {
          a: ['   ', '有效提示'],
          b: 123,
          '   ': '忽略空键'
        },
        errors: [
          null,
          'bad',
          { name: 'user', msg: '必填' },
          { path: 'dept', error: '非法部门' },
          { field: 'x', message: '' },
          { field: '   ', message: '无键' }
        ],
        data: { fieldErrors: { outerData: '外层错误' } },
        response: { data: { data: { fieldErrors: { innerRes: '响应内层错误' } } } }
      })
    ).toEqual({
      a: '有效提示',
      user: '必填',
      dept: '非法部门',
      outerData: '外层错误',
      innerRes: '响应内层错误'
    })

    // 覆盖 prop 为 undefined、无匹配 field 时回退到 $el.querySelector('.is-error')、scrollToField 兜底 keys[0]
    const root = document.createElement('div')
    const errWrap = document.createElement('div')
    errWrap.className = 'is-error'
    const textarea = document.createElement('textarea')
    const focusSpy = vi.spyOn(textarea, 'focus')
    errWrap.appendChild(textarea)
    root.appendChild(errWrap)

    const scrollToField = vi.fn()
    applyServerFieldErrors(
      {
        $el: root,
        scrollToField,
        fields: [{ prop: undefined }, { prop: 'other' }]
      },
      { fieldErrors: { missingProp: '未绑定 prop' } }
    )
    expect(scrollToField).toHaveBeenCalledWith('missingProp')
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })

    // 覆盖 formRef 有 setFieldsError 且 fields 中匹配但无 $el / 无 focusable 场景
    const setFieldsError = vi.fn()
    applyServerFieldErrors(
      { setFieldsError, fields: [{ prop: 'k1', validateState: '' }] },
      { fieldErrors: { k1: 'err1' } }
    )
    expect(setFieldsError).toHaveBeenCalledWith({ k1: 'err1' })

    // 覆盖禁用 input 不被聚焦
    const root2 = document.createElement('div')
    const errWrap2 = document.createElement('div')
    errWrap2.className = 'is-error'
    const disabledInput = document.createElement('input')
    disabledInput.disabled = true
    const disabledSpy = vi.spyOn(disabledInput, 'focus')
    errWrap2.appendChild(disabledInput)
    root2.appendChild(errWrap2)
    applyServerFieldErrors({ $el: root2 }, { fieldErrors: { k2: 'err2' } })
    expect(disabledSpy).not.toHaveBeenCalled()
  })
})
