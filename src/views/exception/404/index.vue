<!-- 404页面 -->
<template>
  <ExceptionPage
    :data="{
      code: '404',
      title: '404',
      desc: $t('exceptionPage.404'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  import ExceptionPage from '../ExceptionPage.vue'

  defineOptions({ name: 'Exception404' })
</script>
