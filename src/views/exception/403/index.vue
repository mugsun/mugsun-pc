<!-- 403页面 -->
<template>
  <ExceptionPage
    :data="{
      code: '403',
      title: '403',
      desc: $t('exceptionPage.403'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  import ExceptionPage from '../ExceptionPage.vue'

  defineOptions({ name: 'Exception403' })
</script>
