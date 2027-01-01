function categories({ model, locale }) {
  return {
    imports: `fetch${model}Categories, type ${model}Category,`,
    before: `<ElCard class="categories" shadow="never">
        <h3><ArtSvgIcon icon="ri:folder-2-line" />{{t('${locale}.categories')}}</h3>
        <ElInput v-model="filter" clearable :placeholder="t('${locale}.filter')" :aria-label="t('${locale}.filter')">
          <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
        </ElInput>
        <ElSkeleton v-if="categoryLoading" animated :rows="4" />
        <ElButton v-else-if="categoryError" data-gate-ignore="shell" @click="loadCategories">
          <ArtSvgIcon icon="ri:refresh-line" />{{t('${locale}.retry')}}
        </ElButton>
        <ElEmpty v-else-if="!categories.length" :description="t('${locale}.noCategory')" :image-size="64"/>
        <template v-else>
          <ElButton data-gate-ignore="shell" link type="primary" @click="selectCategory()">{{ t('${locale}.all') }}</ElButton>
          <ElTree ref="tree" node-key="id" highlight-current :data="categories"
            :empty-text="t('${locale}.noCategory')" :filter-node-method="matches"
            :expand-on-click-node="false" @node-click="selectCategory" />
        </template>
      </ElCard>`,
    script: `const tree=ref<{filter:(text:string)=>void;setCurrentKey:(key:null)=>void}>()
      const filter=ref('')
      const categories=ref<${model}Category[]>([])
      const categoryId=ref<string | number>()
      const categoryLoading=ref(false)
      const categoryError=ref(false)
      function matches(text:string,node:Record<string,unknown>){
        return String(node.label??'').toLocaleLowerCase().includes(text.trim().toLocaleLowerCase())
      }
      watch([filter,tree],()=>tree.value?.filter(filter.value))
      async function loadCategories(){
        categoryLoading.value=true
        categoryError.value=false
        try{ categories.value=await fetch${model}Categories() }
        catch{ categoryError.value=true }
        finally{categoryLoading.value=false}
      }
      onMounted(loadCategories)
      function clearCategory(){
        categoryId.value=undefined
        tree.value?.setCurrentKey(null)
      }
      function selectCategory(node?:${model}Category){
        if(node)categoryId.value=node.id
        else clearCategory()
        void search()
      }`,
    css: `.workspace {
      display: grid;
      grid-template-columns: minmax(200px, 240px) minmax(0, 1fr);
      gap: 16px;
    }

    .categories {
      overflow: auto;

      h3 {
        display: flex;
        gap: 8px;
        align-items: center;
        margin: 0 0 12px;
        color: var(--el-text-color-primary);
      }

      :deep(.el-input) {margin-bottom: 12px;}

      :deep(.el-tree) {margin-top: 8px;}
    }

    @media (width <= 768px) {
      .workspace { grid-template-columns: minmax(0, 1fr); }

      .categories { max-height: 220px; }
    }`
  }
}

function inspector({ model, locale, permission, fields }) {
  return {
    imports: `fetch${model}Detail,`,
    action: `<ElButton data-gate-action="query" v-perm="'${permission}:list'" link type="primary" @click="openDetail(row)">
      <ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{t('${locale}.view')}}
    </ElButton>`,
    after: `<ElDrawer v-model="inspecting" :title="t('${locale}.details')" size="min(580px,96vw)" destroy-on-close @close="cancelDetail">
      <ElSkeleton v-if="detailLoading" :rows="6" animated />
      <ElResult v-else-if="failed" icon="warning" :title="t('${locale}.failed')">
        <template #extra><ElButton data-gate-ignore="shell" @click="loadDetail">{{t('${locale}.retry')}}</ElButton></template>
      </ElResult>
      <template v-else-if="detail">
        <ElDescriptions border :column="1">
          ${fields.map((f) => `<ElDescriptionsItem :label="t('${locale}.fields.${f.key}')">{{ ${f.type === 'status' ? `statusLabel(detail.${f.key})` : `detail.${f.key} ?? '—'`} }}</ElDescriptionsItem>`).join('\n')}
        </ElDescriptions>
        <h3>{{t('${locale}.items')}}</h3>
        <ElTable v-if="detail.items?.length" :data="detail.items" stripe>
          <ElTableColumn prop="label" :label="t('${locale}.item')" show-overflow-tooltip />
          <ElTableColumn prop="value" :label="t('${locale}.value')" show-overflow-tooltip />
        </ElTable>
        <ElEmpty v-else :description="t('${locale}.noItems')" />
      </template>
    </ElDrawer>`,
    script: `const inspecting=ref(false)
      const detailLoading=ref(false)
      const detail=ref<Awaited<ReturnType<typeof fetch${model}Detail>>>()
      const failed=ref(false)
      let selected:string | number | undefined
      let pending:AbortController|undefined
      function cancelDetail(){
        pending?.abort()
        pending=undefined
      }
      onBeforeUnmount(cancelDetail)
      onDeactivated(()=>{cancelDetail();inspecting.value=false})
      function openDetail(row:CrudRow){
        if(typeof row.id!=='string'&&typeof row.id!=='number')return
        selected=row.id
        inspecting.value=true
        void loadDetail()
      }
      async function loadDetail(){
        if(selected===undefined)return
        cancelDetail()
        const request=new AbortController()
        pending=request
        detailLoading.value=true
        failed.value=false
        detail.value=undefined
        try{
          const record=await fetch${model}Detail(selected,request.signal)
          if(pending===request)detail.value=record
        }catch{
          if(pending===request)failed.value=true
        }finally{
          if(pending===request)detailLoading.value=false
        }
      }`
  }
}

function metrics({ locale }) {
  return {
    before: `<section class="metrics" :aria-label="t('${locale}.title')">
      <ElCard v-for="item in metrics" :key="item.key" shadow="never" class="metric">
        <div class="metric-label"><ArtSvgIcon :icon="item.icon" />{{item.label}}</div>
        <ElSkeleton :loading="loading" animated>
          <template #template><ElSkeletonItem variant="h3" /></template>
          <strong>{{error ? '—' : n(item.value)}}</strong>
        </ElSkeleton>
      </ElCard>
    </section>`,
    script: `const metrics=computed(()=>[
      {key:'total',label:t('${locale}.metrics.total'),icon:'ri:bar-chart-2-line',value:pagination.total},
      {key:'page',label:t('${locale}.metrics.page'),icon:'ri:file-list-2-line',value:data.value.length},
      {key:'pages',label:t('${locale}.metrics.pages'),icon:'ri:file-copy-line',value:Math.ceil(pagination.total/Math.max(1,pagination.size))},
      {key:'size',label:t('${locale}.metrics.size'),icon:'ri:pie-chart-line',value:pagination.size}
    ])`,
    css: `.metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }

    .metric {
      background: var(--el-bg-color);
      border-color: var(--el-border-color-lighter);

      strong {
        font-size: 24px;
        font-variant-numeric: tabular-nums;
        color: var(--el-text-color-primary);
      }

      &:nth-child(2) .metric-label {color: var(--el-color-success);}

      &:nth-child(3) .metric-label {color: var(--el-color-warning);}

      &:nth-child(4) .metric-label {color: var(--el-text-color-regular);}
    }

    .metric-label {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-bottom: 8px;
      font-size: 14px;
      color: var(--el-color-primary);
    }

    @media (width <= 768px) {
      .metrics {grid-template-columns: repeat(2, minmax(0, 1fr));gap: 8px;}

      .metric :deep(.el-card__body) {padding: 12px;}
    }`
  }
}

function searchItem(field, locale) {
  const { key, type } = field
  const option = {
    number: "type:'number',props:{controls:false}",
    date: "type:'date',props:{clearable:true,valueFormat:'YYYY-MM-DD'}",
    status: `type:'select',props:{clearable:true},options:[{value:1,label:t('${locale}.enabled')},{value:0,label:t('${locale}.disabled')}]`
  }
  return `{key:'${key}',label:t('${locale}.fields.${key}'),${option[type] ?? "type:'input',props:{clearable:true}"}}`
}

export function page(o) {
  const { model, name, permission, fields, locale, key, tree, detail, cockpit } = o
  const bp = tree ? categories(o) : detail ? inspector(o) : cockpit ? metrics(o) : {}
  const status = fields.filter((f) => f.type === 'status')
  const filters = fields.filter((f) => f.type !== 'text').slice(0, 3)
  if (!filters.length) filters.push(fields[0])
  return `<template>
    <div class="workspace art-full-height">
      ${bp.before ?? ''}
      <section class="records" :aria-label="t('${locale}.title')">
        <ArtSearchBar v-model="filters" :items="searchItems" :span="8" :button-left-limit="0" label-position="top" @search="search" @reset="resetSearch"/>
        <ElCard class="art-table-card" shadow="never">
          <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
            <template #left>
              <ElButton v-perm="'${permission}:save'" data-gate-action="create" type="primary" @click="showDialog('add',to${model}Form(${tree ? '{categoryId:categoryId}' : ''}))">
                <ArtSvgIcon icon="ri:add-line" class="btn-icon"/>{{t('${locale}.create')}}
              </ElButton>
            </template>
          </ArtTableHeader>
          <ArtTable :loading="loading" :columns="columns" :data="data as CrudRow[]" :pagination="paginationMobile"
            :error-message="error?.message" :has-active-filters="searched" :empty-text="t(searched?'${locale}.noMatches':'${locale}.empty')"
            @retry="refreshData" @reset-filters="resetSearch" @pagination:size-change="handleSizeChange" @pagination:current-change="handleCurrentChange">
            ${status.map((f) => `<template #${f.key}="{ row }"><ElTag :type="row.${f.key}===1?'success':'info'">{{statusLabel(row.${f.key})}}</ElTag></template>`).join('\n')}
            <template #operation="{row}">
              <div class="row-actions">
                ${bp.action ?? ''}
                <ElButton v-perm="'${permission}:save'" data-gate-action="edit" link type="primary" @click="showDialog('edit',to${model}Form(row))">
                  <ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{t('${locale}.edit')}}
                </ElButton>
                <ElButton v-perm="'${permission}:remove'" data-gate-action="delete" link type="danger" @click="handleDelete(row)">
                  <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{t('${locale}.remove')}}
                </ElButton>
              </div>
            </template>
          </ArtTable>
        </ElCard>
      </section>
      ${bp.after ?? ''}
      <${model}Dialog v-model:form="currentRow" :visible="dialogVisible" :editing="dialogType==='edit'"
        :saving="saving" :save="handleSubmit" :request-close="requestCloseDialog" />
    </div>
  </template>
  <script setup lang="ts">
  import {computed,ref,${tree ? 'onMounted,watch,' : ''}${detail ? 'onBeforeUnmount,onDeactivated,' : ''}} from 'vue'
  import {useWindowSize} from '@vueuse/core'
  import {useI18n} from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import {useCrud,type CrudRow} from '@/hooks/core/useCrud'
  import type {ColumnOption} from '@/types/component'
  import {fetch${model}Page,fetchSave${model},fetchRemove${model},to${model}Form,${bp.imports ?? ''}} from '@/api/${name}'
  import ${model}Dialog from './modules/${name}-dialog.vue'

  defineOptions({name:'${o.domain === 'system' ? 'Sys' : 'Biz'}${model}'})
  const {t${cockpit ? ',n' : ''}}=useI18n()
  const {width}=useWindowSize()
  const filters=ref<Record<string,unknown>>({})
  const searchItems=computed(()=>[${filters.map((f) => searchItem(f, locale)).join(',\n')}])
  ${status.length ? `const statusLabel=(value:unknown)=>t(value===1?'${locale}.enabled':'${locale}.disabled')` : ''}
  const columnsFactory=():ColumnOption[]=>[
    ${fields.map((f) => `{prop:'${f.key}',label:t('${locale}.fields.${f.key}'),minWidth:${f.type === 'text' ? 200 : 140},${f.type === 'status' ? 'useSlot:true' : 'showOverflowTooltip:true'}}`).join(',\n')},
    {prop:'operation',label:t('${locale}.operation'),useSlot:true,width:${detail ? 252 : 174},fixed:width.value<=768?false:'right'}
  ]
  const {data,loading,error,columns,columnChecks,pagination,paginationMobile,searchParams,
    replaceSearchParams,resetSearchParams,fetchData,refreshData,handleSizeChange,handleCurrentChange,
    dialogVisible,dialogType,currentRow,saving,showDialog,handleSubmit,handleDelete,requestCloseDialog
  }=useCrud({
    persistKey:'${key}',
    listApi:fetch${model}Page, saveApi:fetchSave${model}, removeApi:fetchRemove${model},
    columnsFactory, label:t('${locale}.title'),rowName:row=>row.${fields[0].key}??row.id
  })
  const searched=computed(()=>Object.entries(searchParams).some(([k,v])=>!['pageNum','pageSize'].includes(k)&&v!=null&&v!==''))
  async function search(params:Record<string,unknown>=filters.value){
    replaceSearchParams({...params,${tree ? 'categoryId:categoryId.value,' : ''}pageNum:1,pageSize:pagination.size})
    await fetchData()
  }
  async function resetSearch(){
    filters.value={}
    ${tree ? "filter.value='';clearCategory()" : ''}
    await resetSearchParams()
  }
  ${bp.script ?? ''}
  </script>
  <style lang="scss" scoped>
  .records {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;

    :deep(.el-button) {margin: 0;}
  }

  .btn-icon {margin-right: 4px;}

  ${bp.css ?? ''}

  @media (width <= 480px) {
    .workspace {
      height: auto;
      overflow: auto;
    }

    .art-table-card {
      min-height: 360px;

      :deep(.el-card__body) {padding: 12px;}
    }
  }
  </style>`
}
