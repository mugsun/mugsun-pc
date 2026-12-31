<!-- 403页面 -->
<template>
  <ArtException
    :data="{
      code: '403',
      title: '403',
      desc: $t('exceptionPage.403'),
      btnText: $t('exceptionPage.workbench')
    }"
  />
</template>

<script setup lang="ts">
  defineOptions({ name: 'Exception403' })
</script>
