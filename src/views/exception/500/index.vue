<!-- 500页面 -->
<template>
  <ExceptionPage
    :data="{
      code: '500',
      title: '500',
      desc: $t('exceptionPage.500'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  import ExceptionPage from '../ExceptionPage.vue'

  defineOptions({ name: 'Exception500' })
</script>
