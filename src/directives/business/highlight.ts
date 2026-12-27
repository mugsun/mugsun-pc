/**
 * v-highlight 代码高亮指令
 *
 * 为代码块提供语法高亮、行号显示和一键复制功能。
 * 基于 highlight.js 实现，支持多种编程语言的语法高亮。
 *
 * ## 主要功能
 *
 * - 语法高亮 - 使用 highlight.js 自动识别并高亮代码
 * - 行号显示 - 自动为每行代码添加行号
 * - 一键复制 - 提供复制按钮，点击即可复制代码（自动过滤行号）
 * - 性能优化 - 批量处理代码块，避免阻塞渲染
 * - 动态监听 - 使用 MutationObserver 监听新增代码块
 * - 防重复处理 - 自动标记已处理的代码块，避免重复处理
 *
 * ## 使用示例
 *
 * ```vue
 * <template>
 *   <!-- 基础用法 -->
 *   <div v-highlight v-html="codeContent"></div>
 *
 *   <!-- 配合 Markdown 渲染 -->
 *   <div v-highlight>
 *     <pre><code class="language-javascript">
 *       const hello = 'world';
 *       console.log(hello);
 *     </code></pre>
 *   </div>
 * </template>
 * ```
 *
 * ## 性能优化
 *
 * - 批量处理：每次处理 10 个代码块，避免长时间阻塞
 * - 延迟处理：使用 requestAnimationFrame 分批处理
 * - 重试机制：自动重试处理失败的代码块
 * - 智能监听：只在有新代码块时才触发处理
 *
 * @module directives/highlight
 */

import { App, Directive } from 'vue'
import DOMPurify from 'dompurify'
import { $t } from '@/locales'
import { copyText } from '@/utils/clipboard'

export type HighlightDirective = Directive<HTMLElement>

type HljsInstance = (typeof import('@/utils/ui/hljs'))['default']
let hljsPromise: Promise<HljsInstance> | null = null

/** 按需懒加载精简版 highlight.js，失败时清缓存以便后续重试恢复 */
function loadHljs(): Promise<HljsInstance> {
  if (!hljsPromise) {
    hljsPromise = import('@/utils/ui/hljs')
      .then((mod) => mod.default)
      .catch((err) => {
        hljsPromise = null
        throw err
      })
  }
  return hljsPromise
}

function highlightCode(hljs: HljsInstance, block: HTMLElement) {
  hljs.highlightElement(block)
}

function insertLineNumbers(block: HTMLElement) {
  const lines = block.innerHTML.split('\n')
  const numberedLines = lines
    .map((line, index) => {
      return `<span class="line-number">${index + 1}</span> ${line}`
    })
    .join('\n')
  block.innerHTML = DOMPurify.sanitize(numberedLines)
}

// 添加复制按钮：调整 DOM 结构，将代码部分包裹在 .code-wrapper 内
function addCopyButton(block: HTMLElement) {
  const copyButton = document.createElement('i')
  copyButton.className = 'copy-button'
  copyButton.setAttribute('role', 'button')
  copyButton.tabIndex = 0
  copyButton.setAttribute('aria-label', $t('common.copy'))
  copyButton.innerHTML = DOMPurify.sanitize(
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M7 6V3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3v3c0 .552-.45 1-1.007 1H4.007A1 1 0 0 1 3 21l.003-14c0-.552.45-1 1.006-1zM5.002 8L5 20h10V8zM9 6h8v10h2V4H9z"/></svg>',
    { USE_PROFILES: { svg: true } }
  )
  const triggerCopy = async () => {
    // 过滤掉行号，只复制代码内容
    const codeContent = block.innerText.replace(/^\d+\s+/gm, '')
    const ok = await copyText(codeContent)
    if (ok) {
      ElMessage.success($t('directives.highlight.copySuccess'))
    } else {
      ElMessage.error($t('common.copyFailed'))
    }
  }
  copyButton.onclick = () => {
    void triggerCopy()
  }
  copyButton.onkeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      void triggerCopy()
    }
  }

  const preElement = block.parentElement
  if (preElement) {
    let codeWrapper: HTMLElement
    // 如果代码块还没有被包裹，则创建包裹容器
    if (!block.parentElement.classList.contains('code-wrapper')) {
      codeWrapper = document.createElement('div')
      codeWrapper.className = 'code-wrapper'
      preElement.replaceChild(codeWrapper, block)
      codeWrapper.appendChild(block)
    } else {
      codeWrapper = block.parentElement
    }
    // 将复制按钮添加到 pre 元素（而非 codeWrapper 内），这样它不会随滚动条滚动
    preElement.appendChild(copyButton)
  }
}

function isBlockProcessed(block: HTMLElement): boolean {
  return (
    block.hasAttribute('data-highlighted') ||
    !!block.querySelector('.line-number') ||
    !!block.parentElement?.querySelector('.copy-button')
  )
}

function markBlockAsProcessed(block: HTMLElement) {
  block.setAttribute('data-highlighted', 'true')
}

function processBlock(hljs: HljsInstance, block: HTMLElement) {
  if (isBlockProcessed(block)) {
    return
  }

  try {
    highlightCode(hljs, block)
    insertLineNumbers(block)
    addCopyButton(block)
    markBlockAsProcessed(block)
  } catch (error) {
    console.warn('处理代码块时出错:', error)
  }
}

function processAllCodeBlocks(el: HTMLElement): Promise<void> {
  const blocks = Array.from(el.querySelectorAll<HTMLElement>('pre code'))
  const unprocessedBlocks = blocks.filter((block) => !isBlockProcessed(block))

  if (unprocessedBlocks.length === 0) {
    return Promise.resolve()
  }

  return loadHljs()
    .then((hljs) => {
      const pending = unprocessedBlocks.filter(
        (block) => block.isConnected && !isBlockProcessed(block)
      )
      if (pending.length === 0) return

      if (pending.length <= 10) {
        pending.forEach((block) => processBlock(hljs, block))
      } else {
        const batchSize = 10
        let currentIndex = 0

        const processBatch = () => {
          const batch = pending.slice(currentIndex, currentIndex + batchSize)
          batch.forEach((block) => processBlock(hljs, block))
          currentIndex += batchSize
          if (currentIndex < pending.length) {
            requestAnimationFrame(processBatch)
          }
        }
        processBatch()
      }
    })
    .catch((error) => {
      console.warn('按需加载 highlight.js 失败:', error)
    })
}

function retryProcessing(el: HTMLElement, maxRetries: number = 3, delay: number = 200) {
  let retryCount = 0

  const tryProcess = async () => {
    if (!el.isConnected) return
    await processAllCodeBlocks(el)
    if (!el.isConnected) return

    const remainingBlocks = Array.from(el.querySelectorAll<HTMLElement>('pre code')).filter(
      (block) => !isBlockProcessed(block)
    )

    if (remainingBlocks.length > 0 && retryCount < maxRetries) {
      retryCount++
      setTimeout(() => void tryProcess(), delay * retryCount)
    }
  }

  void tryProcess()
}

const highlightDirective: HighlightDirective = {
  mounted(el: HTMLElement) {
    processAllCodeBlocks(el)

    // 延迟重试以覆盖 v-html 异步渲染出的代码块
    setTimeout(() => {
      retryProcessing(el)
    }, 100)

    const observer = new MutationObserver((mutations) => {
      let hasNewCodeBlocks = false

      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const element = node as HTMLElement
              if (element.tagName === 'PRE' || element.querySelector('pre code')) {
                hasNewCodeBlocks = true
              }
            }
          })
        }
      })

      if (hasNewCodeBlocks) {
        setTimeout(() => {
          processAllCodeBlocks(el)
        }, 50)
      }
    })

    observer.observe(el, {
      childList: true,
      subtree: true
    })
    ;(el as any)._highlightObserver = observer
  },

  updated(el: HTMLElement) {
    setTimeout(() => {
      processAllCodeBlocks(el)
    }, 50)
  },

  unmounted(el: HTMLElement) {
    const observer = (el as any)._highlightObserver
    if (observer) {
      observer.disconnect()
      delete (el as any)._highlightObserver
    }
  }
}

export function setupHighlightDirective(app: App) {
  app.directive('highlight', highlightDirective)
}
