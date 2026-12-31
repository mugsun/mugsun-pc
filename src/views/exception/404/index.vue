<!-- 404页面 -->
<template>
  <ArtException
    :data="{
      code: '404',
      title: '404',
      desc: $t('exceptionPage.404'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  defineOptions({ name: 'Exception404' })
</script>
