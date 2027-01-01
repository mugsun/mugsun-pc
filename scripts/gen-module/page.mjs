function categories({ model, locale }) {
  return {
    imports: `fetch${model}Categories, type ${model}Category,`,
    before: `<ElCard class="categories" shadow="never" :aria-busy="categoryLoading">
        <h2><ArtSvgIcon icon="ri:folder-2-line" aria-hidden="true" />{{t('${locale}.categories')}}</h2>
        <ElInput v-model="filter" clearable :placeholder="t('${locale}.filter')" :aria-label="t('${locale}.filter')">
          <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
        </ElInput>
        <ElSkeleton v-if="categoryLoading" animated :rows="4" />
        <ArtEmptyState v-else-if="categoryError" size="compact" error :description="t('${locale}.failed')">
          <template #actions>
            <ElButton data-gate-action="query" @click="loadCategories">
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{t('${locale}.retry')}}
            </ElButton>
          </template>
        </ArtEmptyState>
        <ArtEmptyState v-else-if="!categories.length" size="compact" :description="t('${locale}.noCategory')"/>
        <template v-else>
          <ElButton class="category-reset" data-gate-action="query" text :bg="categoryId===undefined"
            :aria-pressed="categoryId===undefined" @click="selectCategory()">{{ t('${locale}.all') }}</ElButton>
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
    css: `.workspace.art-full-height {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-columns: clamp(200px, 20%, 264px) minmax(0, 1fr);
    }

    .page-heading {
      grid-column: 1 / -1;
    }

    .categories {
      min-width: 0;
      overflow: auto;
      border-color: var(--art-card-border);
      border-radius: var(--art-radius-md);

      h2 {
        display: flex;
        gap: 8px;
        align-items: center;
        margin: 0 0 12px;
        font-size: 15px;
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      :deep(.el-card__body) {padding: 16px;}

      :deep(.el-input) {margin-bottom: 12px;}

      :deep(.el-tree) {margin-top: 8px;}

      :deep(.el-tree-node__content) {
        min-height: 32px;
        border-radius: var(--art-radius-sm);
      }
    }

    .category-reset {
      justify-content: flex-start;
      width: 100%;

      &[aria-pressed='true'] {
        font-weight: 600;
        color: var(--el-text-color-primary);
        background: var(--el-color-primary-light-9);
      }
    }

    @media (width <= 768px) {
      .workspace.art-full-height {
        display: flex;
        height: auto;
      }

      .categories {
        max-height: 220px;

        :deep(.el-card__body) {padding: 12px;}
      }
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
      <ArtEmptyState v-else-if="failed" error :description="t('${locale}.failed')">
        <template #actions><ElButton data-gate-action="query" type="primary" @click="loadDetail">
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{t('${locale}.retry')}}
        </ElButton></template>
      </ArtEmptyState>
      <section v-else-if="detail" class="detail-panel">
        <ElDescriptions border :column="1">
          ${fields.map((f) => `<ElDescriptionsItem :label="t('${locale}.fields.${f.key}')">${f.type === 'status' ? statusTag(f, 'detail') : `{{detail.${f.key} ?? '—'}}`}</ElDescriptionsItem>`).join('\n')}
        </ElDescriptions>
        <h2>{{t('${locale}.items')}}<span>{{n(detail.items?.length ?? 0)}}</span></h2>
        <ElTable v-if="detail.items?.length" :data="detail.items" stripe>
          <ElTableColumn prop="label" :label="t('${locale}.item')" show-overflow-tooltip />
          <ElTableColumn prop="value" :label="t('${locale}.value')" show-overflow-tooltip />
        </ElTable>
        <ArtEmptyState v-else size="compact" :description="t('${locale}.noItems')" />
      </section>
    </ElDrawer>`,
    css: `.detail-panel {
      overflow-wrap: anywhere;

      :deep(.el-descriptions__label) {
        width: 34%;
        color: var(--el-text-color-regular);
      }

      h2 {
        display: flex;
        gap: 8px;
        align-items: center;
        margin: 24px 0 12px;
        font-size: 16px;
        font-weight: 600;
        color: var(--el-text-color-primary);

        span {
          padding: 2px 8px;
          font-size: 13px;
          font-variant-numeric: tabular-nums;
          background: var(--el-fill-color);
          border-radius: var(--art-radius-sm);
        }
      }
    }`,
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
        <div class="metric-label"><span><ArtSvgIcon :icon="item.icon" aria-hidden="true"/></span>{{item.label}}</div>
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
      gap: var(--art-section-gap);
    }

    .metric {
      min-width: 0;
      background: var(--default-box-color);
      border-color: var(--art-card-border);
      border-radius: var(--art-radius-md);

      :deep(.el-card__body) {padding: 16px;}

      :deep(.el-skeleton__item) {width: 60%;height: 32px;}

      strong {
        display: block;
        font-size: clamp(22px, 2vw, 28px);
        font-variant-numeric: tabular-nums;
        line-height: 32px;
        color: var(--el-text-color-primary);
        overflow-wrap: anywhere;
      }

      &:first-child {
        background: linear-gradient(110deg, var(--el-color-primary-light-9), var(--default-box-color));
        border-color: var(--el-color-primary-light-7);

        .metric-label span {
          color: var(--el-color-white);
          background: var(--el-color-primary);
        }
      }
    }

    .metric-label {
      display: flex;
      gap: 8px;
      align-items: center;
      margin-bottom: 8px;
      font-size: 13px;
      font-weight: 500;
      color: var(--el-text-color-regular);
      overflow-wrap: anywhere;

      span {
        display: grid;
        flex: none;
        place-items: center;
        width: 28px;
        height: 28px;
        font-size: 16px;
        background: var(--el-fill-color);
        border-radius: var(--art-radius-sm);
      }
    }

    @media (width <= 768px) {
      .metrics {grid-template-columns: repeat(2, minmax(0, 1fr));gap: 8px;}

      .metric :deep(.el-card__body) {padding: 12px;}

      .metric-label {min-height: 36px;line-height: 18px;}
    }`
  }
}

function statusTag(field, source) {
  const value = source + '.' + field.key
  return `<ElTag v-if="${value}===0||${value}===1" :type="${value}===1?'success':'info'" effect="light" round>{{statusLabel(${value})}}</ElTag><span v-else>—</span>`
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
      <header class="page-heading">
        <h1><span class="page-symbol"><ArtSvgIcon icon="${cockpit ? 'ri:bar-chart-2-line' : tree ? 'ri:folder-2-line' : 'ri:file-list-2-line'}" aria-hidden="true" /></span>{{t('${locale}.title')}}</h1>
        <div class="summary" role="status" :aria-busy="loading">
          <span v-if="loading">{{t('${locale}.loading')}}</span>
          <span v-else-if="error" class="unavailable">{{t('${locale}.unavailable')}}</span>
          <template v-else>
            {{t(searched?'${locale}.filtered':'${locale}.allRecords')}}
            <strong>${cockpit ? `{{t('${locale}.currentPage',{page:n(pagination.current)})}}` : '{{n(pagination.total)}}'}</strong>
          </template>
        </div>
      </header>
      ${bp.before ?? ''}
      <section class="records" :aria-label="t('${locale}.title')">
        <ArtSearchBar v-model="filters" :items="searchItems" :span="width<=768?12:width<1200?8:6" :button-left-limit="0" label-position="top" @search="search" @reset="resetSearch"/>
        <ElCard class="art-table-card" shadow="never">
          <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
            <template #left>
              <ElButton v-perm="'${permission}:save'" data-gate-action="create" class="create-record" type="primary" @click="createRecord">
                <ArtSvgIcon icon="ri:add-line" class="btn-icon"/>{{t('${locale}.create')}}
              </ElButton>
            </template>
          </ArtTableHeader>
          <ArtTable :loading="loading" :columns="columns" :data="data as CrudRow[]" :pagination="paginationMobile"
            :error-message="error?t('${locale}.failed'):undefined" :has-active-filters="searched" :empty-text="t(searched?'${locale}.noMatches':'${locale}.empty')"
            @retry="refreshData" @reset-filters="resetSearch" @pagination:size-change="handleSizeChange" @pagination:current-change="handleCurrentChange">
            <template v-if="!error && !searched" #empty-actions>
              <ElButton v-perm="'${permission}:save'" data-gate-action="create" type="primary" plain @click="createRecord">
                <ArtSvgIcon icon="ri:add-line" class="btn-icon"/>{{t('${locale}.createFirst')}}
              </ElButton>
            </template>
            ${status.map((f) => `<template #${f.key}="{ row }">${statusTag(f, 'row')}</template>`).join('\n')}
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
  ${tree || detail ? "import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'" : ''}
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import {useCrud,type CrudRow} from '@/hooks/core/useCrud'
  import type {ColumnOption} from '@/types/component'
  import {fetch${model}Page,fetchSave${model},fetchRemove${model},to${model}Form,${bp.imports ?? ''}} from '@/api/${name}'
  import ${model}Dialog from './modules/${name}-dialog.vue'

  defineOptions({name:'${o.domain === 'system' ? 'Sys' : 'Biz'}${model}'})
  const {t,n}=useI18n()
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
  function createRecord(){
    showDialog('add',to${model}Form(${tree ? '{categoryId:categoryId.value}' : ''}))
  }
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
  .workspace {
    gap: var(--art-section-gap);
    min-width: 0;
  }

  .page-heading {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    justify-content: space-between;

    h1 {
      display: flex;
      gap: 12px;
      align-items: center;
      min-width: 0;
      margin: 0;
      font-size: 20px;
      font-weight: 600;
      line-height: 28px;
      color: var(--el-text-color-primary);
      overflow-wrap: anywhere;
    }
  }

  .page-symbol {
    display: grid;
    flex: none;
    place-items: center;
    width: 36px;
    height: 36px;
    font-size: 20px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-radius: var(--art-radius-md);
  }

  .summary {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 32px;
    padding: 4px 12px;
    font-size: 13px;
    color: var(--el-text-color-regular);
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border);
    border-radius: var(--art-radius-md);

    strong {
      padding-inline-start: 12px;
      font-size: 15px;
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-primary);
      border-inline-start: 1px solid var(--art-card-border);
    }

    .unavailable { color: var(--el-text-color-primary); }

    .unavailable::before {
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-inline-end: 8px;
      content: '';
      background: var(--el-color-danger);
      border-radius: 50%;
    }
  }

  .records {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--art-section-gap);
    min-width: 0;
    min-height: 400px;
  }

  .records .art-table-card {
    min-height: 320px;
    margin-top: 0;
  }

  .create-record {
    max-width: 100%;
    height: auto;
    min-height: var(--art-control-height-md);
    line-height: 20px;
    overflow-wrap: anywhere;
    white-space: normal;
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

  @media (width <= 768px) {
    .workspace.art-full-height {
      height: auto;
    }

    .records {flex: none;}

    .records .art-table-card {
      flex: none;
      height: max(400px, 64dvh);

      :deep(.el-card__body) {padding: 12px;}
    }
  }

  @media (width <= 480px) {
    .page-heading h1 {gap: 8px;font-size: 18px;}

    .summary {gap: 8px;padding: 4px 8px;}

    .create-record {width: 100%;}
  }
  </style>`
}
