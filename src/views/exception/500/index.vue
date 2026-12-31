<!-- 500页面 -->
<template>
  <ArtException
    :data="{
      code: '500',
      title: '500',
      desc: $t('exceptionPage.500'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  defineOptions({ name: 'Exception500' })
</script>
