function defaultValue(type, value) {
  if (type === 'number') return `typeof ${value} === 'number' ? ${value} : undefined`
  if (type === 'status') return `${value} === 0 ? 0 : 1`
  return `typeof ${value} === 'string' ? ${value} : ''`
}

export function api({ name, domain, model, fields, tree, detail }) {
  const base = `/api/${domain}/${name}`
  const keys = fields.map((f) => f.key)
  if (tree) keys.push('categoryId')
  return `import request from '@/utils/http'

export interface ${model}Form {
  id?:ApiId
  ${tree ? 'categoryId?:ApiId' : ''}
  ${fields.map((f) => f.key + '?: ' + (['number', 'status'].includes(f.type) ? 'number' : 'string')).join('\n')}
}
export interface ${model}Row extends ${model}Form, Record<string,unknown> { id: ApiId }
export type ${model}Query = ApiPageQuery & Omit<${model}Form, 'id'>

export function to${model}Form(row:Record<string,unknown>={}):${model}Form & Record<string,unknown> {
  return {
    ...(typeof row.id==='string'||typeof row.id==='number'?{id:row.id}:{}),
    ${tree ? "...(typeof row.categoryId==='string'||typeof row.categoryId==='number'?{categoryId:row.categoryId}:{})," : ''}
    ${fields.map((f) => f.key + ': ' + defaultValue(f.type, 'row.' + f.key)).join(',\n')}
  }
}

export function fetch${model}Page(params:${model}Query={}, options?:{signal:AbortSignal}){
  const query: ApiPageQuery={}
  for(const key of ['pageNum','pageSize',${keys.map((k) => "'" + k + "'").join(',')}]) {
    const raw=params[key]
    const value=typeof raw==='string'?raw.trim():raw
    if(value!==undefined&&value!==null&&value!=='') query[key]=value
  }
  return request.get<ApiPageResult<${model}Row>>({url:'${base}/page',params:query,signal:options?.signal})
}
export function fetchSave${model}(form:${model}Form & Record<string,unknown>){
  return request.post<void>({url:'${base}/save',data:to${model}Form(form)})
}
export function fetchRemove${model}(id:ApiId|ApiId[]){
  return request.post<void>({url:'${base}/remove',data:Array.isArray(id)?id:[id]})
}
${
  tree
    ? `export interface ${model}Category { id:ApiId; label:string; children?:${model}Category[] }
export function fetch${model}Categories(){
  return request.get<${model}Category[]>({url:'${base}/categories'})
}`
    : ''
}
${
  detail
    ? `export interface ${model}Item { label:string; value:string|number }
export function fetch${model}Detail(id:ApiId,signal:AbortSignal){
  return request.get<${model}Row & {items?:${model}Item[]}>({url:'${base}/detail',params:{id},signal})
}`
    : ''
}
`
}

function control({ key, type }, locale) {
  const bind = `v-model="form.${key}"`
  switch (type) {
    case 'status':
      return `<ElSelect ${bind}>
      <ElOption :value="1" :label="t('${locale}.enabled')" />
      <ElOption :value="0" :label="t('${locale}.disabled')" />
    </ElSelect>`
    case 'number':
      return `<ElInputNumber ${bind} controls-position="right" />`
    case 'date':
      return `<ElDatePicker ${bind} type="date" value-format="YYYY-MM-DD" />`
    case 'text':
      return `<ElInput ${bind} type="textarea" :rows="3" maxlength="500" show-word-limit />`
    default:
      return `<ElInput v-model.trim="form.${key}" maxlength="128" clearable />`
  }
}

export function dialog({ name, fields, model, locale, permission }) {
  const required = fields.filter((f, i) => f.type !== 'text' || i === 0)
  return `<template>
    <ElDialog :model-value="visible" :close-on-click-modal="false" :before-close="cancel"
      :close-on-press-escape="!busy" :show-close="!busy" destroy-on-close
      :title="t(editing ? '${locale}.editTitle' : '${locale}.create')" width="min(540px,94vw)" align-center>
      <ElForm ref="formRef" class="record-form" :model="form" :rules="rules" label-position="top" :disabled="busy" @submit.prevent="submit">
        ${fields.map((f) => `<ElFormItem prop="${f.key}" :label="t('${locale}.fields.${f.key}')">${control(f, locale)}</ElFormItem>`).join('\n')}
      </ElForm>
      <template #footer>
        <div class="actions">
          <ElButton data-gate-ignore="shell" :disabled="busy" @click="cancel()">{{t('${locale}.cancel')}}</ElButton>
          <ElButton v-perm="'${permission}:save'" data-gate-action="submit" type="primary" :loading="busy" @click="submit">
            <ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{t('${locale}.save')}}
          </ElButton>
        </div>
      </template>
    </ElDialog>
  </template>
  <script setup lang="ts">
  import {computed,ref} from 'vue'
  import {useI18n} from 'vue-i18n'
  import type {FormInstance,FormRules} from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type {${model}Form} from '@/api/${name}'

  const props=defineProps<{
    visible:boolean
    editing:boolean
    saving:boolean
    requestClose:(done?:()=>void)=>Promise<boolean>
    save:(form:${model}Form & Record<string,unknown>)=>Promise<void>
  }>()
  // useCrud snapshots this same draft on open and confirms dirty cancellation.
  const form=defineModel<${model}Form & Record<string,unknown>>('form',{required:true})
  const {t}=useI18n()
  const formRef=ref<FormInstance>()
  const submitting=ref(false)
  const busy=computed(()=>props.saving||submitting.value)
  const rules=computed<FormRules>(()=>({
    ${required.map((f) => `${f.key}:[{required:true,${['string', 'text'].includes(f.type) ? 'whitespace:true,' : ''}message:t('${locale}.required',{field:t('${locale}.fields.${f.key}')}),trigger:'${['string', 'text'].includes(f.type) ? 'blur' : 'change'}'}]`).join(',\n')}
  }))
  function cancel(done?:()=>void){
    if(!busy.value) void props.requestClose(done)
  }
  async function submit(){
    if(busy.value||!formRef.value)return
    submitting.value=true
    try{
      if(await formRef.value.validate().catch(()=>false)) await props.save({...form.value})
    }catch{
      // HTTP handles the error. Keep the current draft open for retry.
    }finally{
      submitting.value=false
    }
  }
  </script>
  <style lang="scss" scoped>
  .record-form {
    :deep(.el-form-item) {margin-bottom: 16px;}

    :deep(.el-form-item__label) {
      height: auto;
      font-weight: 500;
      line-height: 20px;
      color: var(--el-text-color-primary);
      overflow-wrap: anywhere;
    }

    :deep(.el-input-number), :deep(.el-date-editor.el-input) {width: 100%;}

    :deep(.el-form-item__error) {
      position: static;
      padding-top: 4px;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
    padding-top: 16px;
    border-top: 1px solid var(--art-card-border);

    :deep(.el-button) {margin: 0;}
  }

  .btn-icon {margin-right: 4px;}

  @media (width <= 480px) {
    .actions :deep(.el-button) {
      flex: 1;
    }
  }
  </style>`
}

export function unitTest({ domain, name, model, fields }) {
  const first = fields[0]
  const used = new Set(fields.map((field) => field.key))
  let probe = 'extra'
  for (let suffix = 0; used.has(probe); suffix++) {
    probe = 'unexpectedField' + (suffix || '')
  }
  const sample = { date: "'2026-01-02'", status: '0', number: '0', string: "'v1'", text: "'v1'" }[
    first.type
  ]
  return `import {describe,it,expect,vi} from 'vitest'
import {createApp,defineComponent,h,nextTick} from 'vue'
import request from '@/utils/http'
import {fetch${model}Page,fetchSave${model},fetchRemove${model},to${model}Form} from '@/api/${name}'
import Dialog from '@/views/${domain}/${name}/modules/${name}-dialog.vue'

vi.mock('@/utils/http',()=>({default:{get:vi.fn(),post:vi.fn()}}))
vi.mock('vue-i18n',()=>({useI18n:()=>({t:(key:string)=>key})}))
vi.mock('@/components/core/base/art-svg-icon/index.vue',()=>({default:{render:()=>null}}))

describe('${model}',()=>{
  it('filters query and save payloads and preserves IDs',async()=>{
    await fetch${model}Page({pageNum:1,pageSize:10,${first.key}:${sample},${probe}:'v1'})
    expect(request.get).toHaveBeenCalledWith(expect.objectContaining({
      url:'/api/${domain}/${name}/page',params:{pageNum:1,pageSize:10,${first.key}:${sample}}
    }))
    const record={id:'t1',${first.key}:${sample},${probe}:'v1'}
    await fetchSave${model}(record)
    expect(request.post).toHaveBeenCalledWith({url:'/api/${domain}/${name}/save',data:to${model}Form(record)})
    expect(to${model}Form(record)).not.toHaveProperty('${probe}')
    expect(to${model}Form(record)).toMatchObject({id:'t1',${first.key}:${sample}})
    await fetchRemove${model}('t1')
    expect(request.post).toHaveBeenCalledWith({url:'/api/${domain}/${name}/remove',data:['t1']})
  })

  it('validates before saving, prevents duplicate submits and delegates dirty cancellation',async()=>{
    const save=vi.fn().mockResolvedValue(undefined)
    const requestClose=vi.fn().mockResolvedValue(false)
    const validate=vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true)
    const form=to${model}Form({${first.key}:${sample}})
    const app=createApp(Dialog,{visible:true,editing:false,saving:false,form,requestClose,save})
    app.directive('perm',()=>{})
    app.component('ElDialog',defineComponent({
      setup(_, {slots}){return ()=>h('div',[slots.default?.(),slots.footer?.()])}
    }))
    app.component('ElForm',defineComponent({
      inheritAttrs:false,
      setup(_, {expose}){expose({validate});return ()=>h('form')}
    }))
    app.component('ElButton',defineComponent({
      setup(_, {slots}){return ()=>h('button',slots.default?.())}
    }))
    for(const tag of ['ElFormItem','ElInput','ElInputNumber','ElDatePicker','ElSelect','ElOption']){
      app.component(tag,{render:()=>null})
    }
    const host=document.createElement('div')
    app.mount(host)
    try{
      const submit=host.querySelector<HTMLButtonElement>('[data-gate-action="submit"]')!
      submit.click()
      await nextTick()
      await nextTick()
      expect(save).not.toHaveBeenCalled()
      submit.click()
      submit.click()
      await vi.waitFor(()=>expect(save).toHaveBeenCalledTimes(1))
      expect(validate).toHaveBeenCalledTimes(2)
      expect(save).toHaveBeenCalledWith(form)
      host.querySelector<HTMLButtonElement>('[data-gate-ignore="shell"]')!.click()
      expect(requestClose).toHaveBeenCalledTimes(1)
    }finally{
      app.unmount()
    }
  })
})`
}
