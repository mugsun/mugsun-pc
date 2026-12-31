<!-- 图片裁剪组件 github: https://github.com/acccccccb/vue-img-cutter/tree/master -->
<template>
  <div class="cutter-container">
    <div class="cutter-component">
      <div class="title">{{ title }}</div>
      <ImgCutter
        :key="cutterVersion"
        ref="imgCutterModal"
        @cutDown="cutDownImg"
        @onPrintImg="cutterPrintImg"
        @onImageLoadComplete="handleImageLoadComplete"
        @onImageLoadError="handleImageLoadError"
        @onClearAll="handleClearAll"
        v-bind="cutterProps"
        class="img-cutter"
      >
        <template #choose>
          <ElButton type="primary" plain v-ripple>
            {{ $t('components.cutterImg.selectImage') }}
          </ElButton>
        </template>
        <template #cancel>
          <ElButton type="danger" plain v-ripple>
            {{ $t('components.cutterImg.clear') }}
          </ElButton>
        </template>
        <template #confirm>
          <div></div>
        </template>
      </ImgCutter>
    </div>

    <div v-if="showPreview" class="preview-container">
      <div class="title">{{ previewTitle }}</div>
      <div
        class="preview-box"
        :style="{
          width: `${cutterProps.cutWidth}px`,
          aspectRatio: `${cutterProps.cutWidth} / ${cutterProps.cutHeight}`
        }"
      >
        <img
          class="preview-img"
          :src="temImgPath"
          :alt="$t('components.cutterImg.previewAlt')"
          v-if="temImgPath"
        />
      </div>
      <ElButton class="download-btn" @click="downloadImg" :disabled="!temImgPath" v-ripple>{{
        $t('components.cutterImg.downloadImage')
      }}</ElButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import ImgCutter from 'vue-img-cutter'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ArtCutterImg' })

  const { t } = useI18n()

  interface CutterProps {
    // 基础配置
    /** 是否模态框 */
    isModal?: boolean
    /** 是否显示工具栏 */
    tool?: boolean
    /** 工具栏背景色 */
    toolBgc?: string
    /** 标题 */
    title?: string
    /** 预览标题 */
    previewTitle?: string
    /** 是否显示预览 */
    showPreview?: boolean

    // 尺寸相关
    /** 容器宽度 */
    boxWidth?: number
    /** 容器高度 */
    boxHeight?: number
    /** 裁剪宽度 */
    cutWidth?: number
    /** 裁剪高度 */
    cutHeight?: number
    /** 是否允许大小调整 */
    sizeChange?: boolean

    // 移动和缩放
    /** 是否允许移动 */
    moveAble?: boolean
    /** 是否允许图片移动 */
    imgMove?: boolean
    /** 是否允许缩放 */
    scaleAble?: boolean

    // 图片相关
    /** 是否显示原始图片 */
    originalGraph?: boolean
    /** 是否允许跨域 */
    crossOrigin?: boolean
    /** 文件类型 */
    fileType?: 'png' | 'jpeg' | 'webp'
    /** 质量 */
    quality?: number

    // 水印
    /** 水印文本 */
    watermarkText?: string
    /** 水印字体大小 */
    watermarkFontSize?: number
    /** 水印颜色 */
    watermarkColor?: string

    // 其他功能
    /** 是否保存裁剪位置 */
    saveCutPosition?: boolean
    /** 是否预览模式 */
    previewMode?: boolean

    // 输入图片
    imgUrl?: string
    modelValue?: string | null
  }

  interface CutterResult {
    fileName: string
    file: File
    blob: Blob
    dataURL: string
  }

  const props = withDefaults(defineProps<CutterProps>(), {
    // 基础配置默认值
    isModal: false,
    tool: true,
    toolBgc: 'var(--el-bg-color)',
    title: '',
    previewTitle: '',
    showPreview: true,

    // 尺寸相关默认值
    boxWidth: 700,
    boxHeight: 458,
    cutWidth: 470,
    cutHeight: 270,
    sizeChange: true,

    // 移动和缩放默认值
    moveAble: true,
    imgMove: true,
    scaleAble: true,

    // 图片相关默认值
    originalGraph: true,
    crossOrigin: true,
    fileType: 'png',
    quality: 0.9,

    // 水印默认值
    watermarkText: '',
    watermarkFontSize: 20,
    watermarkColor: '#ffffff',

    // 其他功能默认值
    saveCutPosition: true,
    previewMode: true
  })

  const emit = defineEmits([
    'update:modelValue',
    'update:imgUrl',
    'error',
    'imageLoadComplete',
    'imageLoadError'
  ])

  const temImgPath = ref('')
  const cutterVersion = ref(0)
  const imgCutterModal = ref<{ handleOpen: (image: { name: string; src: string }) => void }>()
  const { width } = useWindowSize()
  const scale = computed(() => Math.min(1, Math.max(1, width.value - 80) / props.boxWidth))

  const cutterProps = computed(() => {
    const options = { ...props }
    delete options.modelValue
    delete options.imgUrl
    const fit = (size: number) => Math.round(size * scale.value)
    return {
      ...options,
      boxWidth: fit(props.boxWidth),
      boxHeight: fit(props.boxHeight),
      cutWidth: fit(props.cutWidth),
      cutHeight: fit(props.cutHeight),
      WatermarkText: props.watermarkText,
      WatermarkFontSize: props.watermarkFontSize,
      WatermarkColor: props.watermarkColor
    }
  })

  function preloadImage(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => resolve()
      img.onerror = reject
      img.src = url
    })
  }

  watch(
    () => (props.modelValue === undefined ? props.imgUrl : props.modelValue),
    async (url, previous, onCleanup) => {
      temImgPath.value = url || ''
      if (!url) {
        // 仅清空预览会留下裁剪画布，下一次 onPrintImg 又会写回旧图片。
        if (previous) cutterVersion.value++
        return
      }
      let stale = false
      onCleanup(() => {
        stale = true
      })
      try {
        await preloadImage(url)
        if (stale) return
        imgCutterModal.value?.handleOpen({
          name: t('components.cutterImg.defaultImageName'),
          src: url
        })
      } catch (error) {
        if (stale) return
        emit('error', error)
      }
    },
    { immediate: true }
  )

  function cutterPrintImg(result: { dataURL: string }) {
    temImgPath.value = result.dataURL
  }

  function cutDownImg(result: CutterResult) {
    emit('update:modelValue', result.dataURL)
    emit('update:imgUrl', result.dataURL)
  }

  function handleImageLoadComplete(result: unknown) {
    emit('imageLoadComplete', result)
  }

  function handleImageLoadError(error: unknown) {
    emit('error', error)
    emit('imageLoadError', error)
  }

  function handleClearAll() {
    temImgPath.value = ''
  }

  function downloadImg() {
    const a = document.createElement('a')
    a.href = temImgPath.value
    a.download = 'image.png'
    a.click()
  }
</script>

<style lang="scss" scoped>
  .cutter-container {
    display: flex;
    flex-flow: row wrap;
    gap: 16px 30px;
    max-width: 100%;

    .title {
      padding-bottom: 10px;
      font-size: 18px;
      font-weight: 500;
    }

    .cutter-component,
    .preview-container {
      min-width: 0;
      max-width: 100%;
    }

    .preview-container {
      .preview-box {
        max-width: 100%;
        background-color: var(--art-active-color) !important;

        .preview-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
      }

      .download-btn {
        display: block;
        margin: 20px auto;
      }
    }

    :deep(.toolBoxControl) {
      z-index: 100;
    }

    :deep(.dockMain) {
      right: 0;
      bottom: -40px;
      left: 0;
      z-index: 10;
      padding: 0;
      background-color: transparent !important;
      opacity: 1;
    }

    :deep(.copyright) {
      display: none !important;
    }

    :deep(.i-dialog-footer) {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
      margin-top: 60px !important;

      .el-button + .el-button {
        margin-left: 0;
      }
    }

    :deep(.dockBtn) {
      height: 26px;
      padding: 0 10px;
      font-size: 12px;
      line-height: 26px;
      color: var(--el-color-primary) !important;
      background-color: var(--el-color-primary-light-9) !important;
      border: 1px solid var(--el-color-primary-light-4) !important;
    }

    :deep(.dockBtnScrollBar) {
      margin: 0 10px 0 6px;
      background-color: var(--el-color-primary-light-1);
    }

    :deep(.scrollBarControl) {
      border-color: var(--el-color-primary);
    }

    :deep(.closeIcon) {
      line-height: 15px !important;
    }
  }

  @media (width <= 480px) {
    .cutter-container {
      justify-content: center;

      :deep(.dialogMain) {
        box-sizing: border-box;
        max-width: calc(100vw - 24px) !important;
        max-height: calc(100dvh - 32px);
        overflow: auto;
      }

      :deep(.dockMain) {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        justify-content: center;
        height: auto;
      }

      :deep(.i-dialog-footer) {
        height: auto;
        white-space: normal;
      }
    }
  }

  html.dark {
    .cutter-container {
      :deep(.toolBox) {
        border: transparent;
      }

      :deep(.dialogMain) {
        color: var(--el-text-color-primary);
        background-color: var(--el-bg-color) !important;
      }

      :deep(.i-dialog-footer) {
        .btn {
          background-color: var(--el-color-primary) !important;
          border: transparent;
        }
      }
    }
  }
</style>
