<!-- 登录、注册、忘记密码左侧品牌建筑舞台（Mugsun） -->
<template>
  <div class="login-left-view">
    <div class="stage-grid" aria-hidden="true" />
    <div class="stage-vignette" aria-hidden="true" />

    <div class="logo">
      <AuthBrandLogo class="icon" />
    </div>

    <div class="hero" role="img" :aria-label="$t('pages.auth.leftView.stageAlt')">
      <svg
        class="iso-stage-svg"
        viewBox="0 0 640 460"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <!-- 地面投影柔光 -->
          <radialGradient id="iso-floor-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" style="stop-color: var(--iso-shadow-core)" />
            <stop offset="68%" style="stop-color: var(--iso-shadow-mid)" />
            <stop offset="100%" style="stop-color: transparent" />
          </radialGradient>

          <!-- 底座三面 -->
          <linearGradient
            id="iso-base-top"
            x1="144"
            y1="222"
            x2="496"
            y2="398"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-base-top-a)" />
            <stop offset="100%" style="stop-color: var(--iso-base-top-b)" />
          </linearGradient>
          <linearGradient
            id="iso-base-left"
            x1="144"
            y1="310"
            x2="320"
            y2="422"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-side-left-a)" />
            <stop offset="100%" style="stop-color: var(--iso-side-left-b)" />
          </linearGradient>
          <linearGradient
            id="iso-base-right"
            x1="320"
            y1="398"
            x2="496"
            y2="334"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-side-right-a)" />
            <stop offset="100%" style="stop-color: var(--iso-side-right-b)" />
          </linearGradient>

          <!-- 中层三面（半透明国密防护层） -->
          <linearGradient
            id="iso-mid-top"
            x1="176"
            y1="158"
            x2="464"
            y2="298"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-mid-top-a)" />
            <stop offset="100%" style="stop-color: var(--iso-mid-top-b)" />
          </linearGradient>
          <linearGradient
            id="iso-mid-left"
            x1="176"
            y1="228"
            x2="320"
            y2="316"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-mid-left)" />
            <stop offset="100%" style="stop-color: var(--iso-mid-left-b)" />
          </linearGradient>
          <linearGradient
            id="iso-mid-right"
            x1="320"
            y1="300"
            x2="464"
            y2="244"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-mid-right)" />
            <stop offset="100%" style="stop-color: var(--iso-mid-right-b)" />
          </linearGradient>

          <!-- 顶层三面 -->
          <linearGradient
            id="iso-top-top"
            x1="208"
            y1="98"
            x2="432"
            y2="206"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-top-top-a)" />
            <stop offset="100%" style="stop-color: var(--iso-top-top-b)" />
          </linearGradient>
          <linearGradient
            id="iso-top-left"
            x1="208"
            y1="152"
            x2="320"
            y2="220"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-top-left-a)" />
            <stop offset="100%" style="stop-color: var(--iso-top-left-b)" />
          </linearGradient>
          <linearGradient
            id="iso-top-right"
            x1="320"
            y1="208"
            x2="432"
            y2="164"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-top-right-a)" />
            <stop offset="100%" style="stop-color: var(--iso-top-right-b)" />
          </linearGradient>

          <!-- 主盾棱镜切面渐变 -->
          <linearGradient
            id="prism-left"
            x1="274"
            y1="54"
            x2="320"
            y2="146"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-prism-hi)" />
            <stop offset="100%" style="stop-color: var(--iso-prism-mid)" />
          </linearGradient>
          <linearGradient
            id="prism-right"
            x1="320"
            y1="54"
            x2="366"
            y2="146"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-prism-mid)" />
            <stop offset="100%" style="stop-color: var(--iso-prism-deep)" />
          </linearGradient>
          <linearGradient
            id="prism-crown"
            x1="286"
            y1="48"
            x2="354"
            y2="82"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-prism-crown-a)" />
            <stop offset="100%" style="stop-color: var(--iso-prism-crown-b)" />
          </linearGradient>
          <linearGradient
            id="bus-stroke"
            x1="320"
            y1="146"
            x2="320"
            y2="338"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" style="stop-color: var(--iso-accent)" stop-opacity="0.92" />
            <stop offset="50%" style="stop-color: var(--iso-accent)" stop-opacity="0.58" />
            <stop offset="100%" style="stop-color: var(--iso-accent)" stop-opacity="0.24" />
          </linearGradient>

          <filter id="iso-soft-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
        </defs>

        <!-- 外围建筑制图基准框与参考菱形 -->
        <g class="iso-draft-guides">
          <polygon
            points="320,188 564,310 320,432 76,310"
            stroke="var(--iso-guide)"
            stroke-width="1"
            stroke-dasharray="3 6"
          />
          <line
            x1="320"
            y1="32"
            x2="320"
            y2="444"
            stroke="var(--iso-guide-faint)"
            stroke-width="1"
          />
          <line
            x1="60"
            y1="310"
            x2="580"
            y2="310"
            stroke="var(--iso-guide-faint)"
            stroke-width="1"
          />

          <!-- 四角制图十字准星 -->
          <g stroke="var(--iso-tick)" stroke-width="1" stroke-linecap="square">
            <path d="M84 94h12M90 88v12" />
            <path d="M544 94h12M550 88v12" />
            <path d="M84 402h12M90 396v12" />
            <path d="M544 402h12M550 396v12" />
          </g>
        </g>

        <!-- 接地柔光阴影 -->
        <ellipse cx="320" cy="348" rx="188" ry="82" fill="url(#iso-floor-shadow)" />

        <!-- Tier 1: 多租户六库底座 (y-center = 310, rx=176, ry=88, h=24) -->
        <g class="iso-tier iso-tier--base">
          <!-- 左立面 -->
          <polygon
            points="144,310 320,398 320,422 144,334"
            fill="url(#iso-base-left)"
            stroke="var(--iso-edge)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <!-- 右立面 -->
          <polygon
            points="496,310 320,398 320,422 496,334"
            fill="url(#iso-base-right)"
            stroke="var(--iso-edge)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <!-- 顶面 -->
          <polygon
            points="320,222 496,310 320,398 144,310"
            fill="url(#iso-base-top)"
            stroke="var(--iso-rim-base)"
            stroke-width="1.2"
            stroke-linejoin="round"
          />

          <!-- 内嵌等距线格（底座结构） -->
          <polygon
            points="320,237 466,310 320,383 174,310"
            stroke="var(--iso-inset-line)"
            stroke-width="1"
            fill="none"
          />
          <!-- 前沿六库插槽（PG / MySQL / DM / openGauss / Oracle / Kingbase） -->
          <g class="iso-db-slots">
            <!-- 左前沿 3 个节点槽 -->
            <polygon
              points="210,322 224,315 238,322 224,329"
              fill="var(--iso-slot-fill)"
              stroke="var(--iso-slot-stroke)"
              stroke-width="1"
            />
            <polygon
              points="244,339 258,332 272,339 258,346"
              fill="var(--iso-slot-fill)"
              stroke="var(--iso-slot-stroke)"
              stroke-width="1"
            />
            <polygon
              points="278,356 292,349 306,356 292,363"
              fill="var(--iso-slot-active)"
              stroke="var(--iso-accent)"
              stroke-width="1"
            />
            <!-- 右前沿 3 个节点槽 -->
            <polygon
              points="334,356 348,349 362,356 348,363"
              fill="var(--iso-slot-active)"
              stroke="var(--iso-accent)"
              stroke-width="1"
            />
            <polygon
              points="368,339 382,332 396,339 382,346"
              fill="var(--iso-slot-fill)"
              stroke="var(--iso-slot-stroke)"
              stroke-width="1"
            />
            <polygon
              points="402,322 416,315 430,322 416,329"
              fill="var(--iso-slot-fill)"
              stroke="var(--iso-slot-stroke)"
              stroke-width="1"
            />

            <!-- 立面微小指示刻槽 -->
            <line
              x1="215"
              y1="358"
              x2="233"
              y2="367"
              stroke="var(--iso-slot-stroke)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              x1="249"
              y1="375"
              x2="267"
              y2="384"
              stroke="var(--iso-slot-stroke)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              x1="283"
              y1="392"
              x2="301"
              y2="401"
              stroke="var(--iso-accent)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              x1="339"
              y1="401"
              x2="357"
              y2="392"
              stroke="var(--iso-accent)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              x1="373"
              y1="384"
              x2="391"
              y2="375"
              stroke="var(--iso-slot-stroke)"
              stroke-width="2"
              stroke-linecap="round"
            />
            <line
              x1="407"
              y1="367"
              x2="425"
              y2="358"
              stroke="var(--iso-slot-stroke)"
              stroke-width="2"
              stroke-linecap="round"
            />
          </g>
        </g>

        <!-- 中心虚线等距数据总线（底座 → 中层） -->
        <line
          class="iso-bus-line"
          x1="320"
          y1="312"
          x2="320"
          y2="232"
          stroke="url(#bus-stroke)"
          stroke-width="1.5"
          stroke-dasharray="4 5"
        />

        <!-- 底座中层投影 -->
        <polygon
          points="320,256 446,316 320,376 194,316"
          fill="var(--iso-tier-shadow)"
          filter="url(#iso-soft-blur)"
        />

        <!-- Tier 2: 国密 SM2 与行为防护层 (y-center = 228, rx=144, ry=72, h=15) -->
        <g class="iso-tier iso-tier--mid">
          <polygon
            points="176,228 320,300 320,315 176,243"
            fill="url(#iso-mid-left)"
            stroke="var(--iso-rim-mid)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <polygon
            points="464,228 320,300 320,315 464,243"
            fill="url(#iso-mid-right)"
            stroke="var(--iso-rim-mid)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <polygon
            points="320,156 464,228 320,300 176,228"
            fill="url(#iso-mid-top)"
            stroke="var(--iso-rim-mid)"
            stroke-width="1.2"
            stroke-linejoin="round"
          />
          <!-- 护盾电路细线 -->
          <polygon
            points="320,176 424,228 320,280 216,228"
            stroke="var(--iso-accent-soft)"
            stroke-width="1"
            fill="none"
          />
          <!-- 四角 + 精密定位刻标 -->
          <g stroke="var(--iso-tick-accent)" stroke-width="1" stroke-linecap="square">
            <path d="M316 146h8M320 142v8" />
            <path d="M472 228h8M476 224v8" />
            <path d="M160 228h8M164 224v8" />
            <path d="M316 322h8M320 318v8" />
          </g>
        </g>

        <!-- 中层顶层投影 -->
        <polygon
          points="320,180 416,228 320,276 224,228"
          fill="var(--iso-tier-shadow)"
          filter="url(#iso-soft-blur)"
        />

        <!-- 中心虚线等距数据总线（中层 → 顶层 → 盾体） -->
        <line
          class="iso-bus-line"
          x1="320"
          y1="228"
          x2="320"
          y2="146"
          stroke="url(#bus-stroke)"
          stroke-width="1.5"
          stroke-dasharray="4 5"
        />

        <!-- Tier 3: 业务 / AI / GIS 引擎层 (y-center = 152, rx=112, ry=56, h=13) -->
        <g class="iso-tier iso-tier--top">
          <polygon
            points="208,152 320,208 320,221 208,165"
            fill="url(#iso-top-left)"
            stroke="var(--iso-rim-top)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <polygon
            points="432,152 320,208 320,221 432,165"
            fill="url(#iso-top-right)"
            stroke="var(--iso-rim-top)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <polygon
            points="320,96 432,152 320,208 208,152"
            fill="url(#iso-top-top)"
            stroke="var(--iso-rim-top)"
            stroke-width="1.25"
            stroke-linejoin="round"
          />
          <!-- 顶板内框与高光脊线 -->
          <polygon
            points="320,110 404,152 320,194 236,152"
            stroke="var(--iso-accent-soft)"
            stroke-width="1"
            fill="none"
          />
          <circle cx="320" cy="152" r="2.5" fill="var(--iso-accent)" opacity="0.65" />
          <!-- 棱镜悬浮投影 -->
          <ellipse
            cx="320"
            cy="154"
            rx="34"
            ry="15"
            fill="var(--iso-prism-shadow)"
            filter="url(#iso-soft-blur)"
          />
        </g>

        <!-- 顶部核心焦点：多切面几何安全盾棱镜 -->
        <g class="iso-prism">
          <!-- 顶冠切面 -->
          <polygon
            points="320,44 360,64 320,82 280,64"
            fill="url(#prism-crown)"
            stroke="var(--iso-prism-edge)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <!-- 左盾面 -->
          <polygon
            points="280,64 320,82 320,144 294,126 280,98"
            fill="url(#prism-left)"
            stroke="var(--iso-prism-edge)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <!-- 右盾面 -->
          <polygon
            points="360,64 320,82 320,144 346,126 360,98"
            fill="url(#prism-right)"
            stroke="var(--iso-prism-edge)"
            stroke-width="1"
            stroke-linejoin="round"
          />
          <!-- 中心高光棱脊 -->
          <line
            x1="320"
            y1="82"
            x2="320"
            y2="144"
            stroke="var(--iso-prism-specular)"
            stroke-width="1.2"
          />
          <!-- 内核几何菱形锁芯 -->
          <polygon
            points="320,91 331,103 320,115 309,103"
            fill="var(--iso-core-fill)"
            stroke="var(--iso-prism-specular)"
            stroke-width="1"
          />
          <circle cx="320" cy="103" r="2.2" fill="var(--iso-core-dot)" />
        </g>
      </svg>
    </div>

    <div class="text-wrap">
      <h2>{{ $t('login.leftView.title') }}</h2>
      <p>{{ $t('login.leftView.subTitle') }}</p>

      <ul class="capability-strip">
        <li class="capability-item">
          <ArtSvgIcon icon="ri:shield-keyhole-line" class="capability-icon" />
          <span>{{ $t('pages.auth.leftView.pillarCrypto') }}</span>
        </li>
        <li class="capability-sep" aria-hidden="true" />
        <li class="capability-item">
          <ArtSvgIcon icon="ri:building-line" class="capability-icon" />
          <span>{{ $t('pages.auth.leftView.pillarTenant') }}</span>
        </li>
        <li class="capability-sep" aria-hidden="true" />
        <li class="capability-item">
          <ArtSvgIcon icon="ri:lock-2-line" class="capability-icon" />
          <span>{{ $t('pages.auth.leftView.pillarCaptcha') }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
  import AuthBrandLogo from './AuthBrandLogo.vue'

  defineProps<{
    hideContent?: boolean
  }>()
</script>

<style lang="scss" scoped>
  .login-left-view {
    /* 亮色建筑舞台色彩变量（solid fallback + @supports color-mix 跟随主色实时响应） */
    --iso-accent: var(--el-color-primary, #2b5ae0);
    --iso-accent-soft: rgb(43 90 224 / 22%);
    --iso-guide: rgb(15 23 42 / 9%);
    --iso-guide-faint: rgb(15 23 42 / 5%);
    --iso-tick: rgb(15 23 42 / 24%);
    --iso-tick-accent: rgb(43 90 224 / 42%);
    --iso-shadow-core: rgb(15 23 42 / 11%);
    --iso-shadow-mid: rgb(15 23 42 / 4%);
    --iso-tier-shadow: rgb(15 23 42 / 7%);
    --iso-prism-shadow: rgb(43 90 224 / 18%);
    --iso-base-top-a: #fff;
    --iso-base-top-b: #eef2f8;
    --iso-side-left-a: #e3e9f3;
    --iso-side-left-b: #d5dde9;
    --iso-side-right-a: #cbd5e4;
    --iso-side-right-b: #bfcadd;
    --iso-edge: rgb(15 23 42 / 11%);
    --iso-rim-base: rgb(15 23 42 / 14%);
    --iso-inset-line: rgb(15 23 42 / 8%);
    --iso-slot-fill: #e8edf5;
    --iso-slot-stroke: rgb(15 23 42 / 16%);
    --iso-slot-active: rgb(43 90 224 / 14%);
    --iso-mid-top-a: rgb(255 255 255 / 92%);
    --iso-mid-top-b: rgb(236 242 252 / 86%);
    --iso-mid-left: rgb(225 234 248 / 78%);
    --iso-mid-left-b: rgb(210 222 242 / 82%);
    --iso-mid-right: rgb(202 215 236 / 78%);
    --iso-mid-right-b: rgb(186 202 228 / 82%);
    --iso-rim-mid: rgb(43 90 224 / 28%);
    --iso-top-top-a: #fff;
    --iso-top-top-b: #f3f6fc;
    --iso-top-left-a: #e8eef8;
    --iso-top-left-b: #d8e1f0;
    --iso-top-right-a: #ced8ea;
    --iso-top-right-b: #bcc9e0;
    --iso-rim-top: rgb(43 90 224 / 32%);
    --iso-prism-crown-a: #93b4fb;
    --iso-prism-crown-b: #5a83ee;
    --iso-prism-hi: #4b77eb;
    --iso-prism-mid: var(--el-color-primary, #2b5ae0);
    --iso-prism-deep: #1e3fa3;
    --iso-prism-edge: rgb(255 255 255 / 50%);
    --iso-prism-specular: rgb(255 255 255 / 72%);
    --iso-core-fill: rgb(255 255 255 / 26%);
    --iso-core-dot: #fff;

    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 56vw;
    height: 100%;
    padding: 32px 44px 40px;
    overflow: hidden;
    background-color: #f2f5fb;
    background-image:
      radial-gradient(ellipse 68% 58% at 48% 38%, #fff 0%, #f2f5fb 58%, #e8edf6 100%),
      radial-gradient(ellipse 52% 46% at 18% 12%, rgb(43 90 224 / 6%) 0%, transparent 72%);
    background-image:
      radial-gradient(
        ellipse 68% 58% at 48% 38%,
        #fff 0%,
        color-mix(in srgb, var(--el-color-primary-light-9, #ecf2fe) 46%, #f4f6fa) 58%,
        #e8edf6 100%
      ),
      radial-gradient(
        ellipse 52% 46% at 18% 12%,
        color-mix(in srgb, var(--el-color-primary, #2b5ae0) 6%, transparent) 0%,
        transparent 72%
      );
    border-right: 1px solid rgb(15 23 42 / 7%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .login-left-view {
      --iso-accent-soft: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 24%, transparent);
      --iso-tick-accent: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 44%, transparent);
      --iso-prism-shadow: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 18%, transparent);
      --iso-slot-active: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 14%, #eef2f8);
      --iso-rim-mid: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 28%, rgb(15 23 42 / 14%));
      --iso-rim-top: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 32%, rgb(15 23 42 / 12%));
      --iso-prism-crown-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 58%, #fff);
      --iso-prism-crown-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 80%, #dbeafe);
      --iso-prism-hi: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 86%, #fff);
      --iso-prism-deep: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 76%, #0f172a);
    }
  }

  .stage-grid {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background-image:
      linear-gradient(rgb(15 23 42 / 5%) 1px, transparent 1px),
      linear-gradient(90deg, rgb(15 23 42 / 5%) 1px, transparent 1px);
    background-size: 44px 44px;
    -webkit-mask-image: radial-gradient(ellipse 74% 64% at 50% 44%, #000 18%, transparent 78%);
    mask-image: radial-gradient(ellipse 74% 64% at 50% 44%, #000 18%, transparent 78%);
  }

  .stage-vignette {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background: linear-gradient(180deg, transparent 70%, rgb(232 237 246 / 45%) 100%);
  }

  .logo {
    position: relative;
    z-index: 10;
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .hero {
    position: relative;
    z-index: 6;
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 8px 12px;
  }

  .iso-stage-svg {
    width: 100%;
    max-width: 600px;
    height: auto;
    max-height: 100%;
    overflow: visible;
    animation: isoRise 0.65s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .iso-bus-line {
    animation: isoBusFlow 4.8s linear infinite;
  }

  .text-wrap {
    position: relative;
    z-index: 10;
    text-align: center;
    animation: isoRise 0.65s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;

    h2 {
      margin: 0;
      font-size: 24px;
      font-weight: 600;
      line-height: 1.32;
      color: var(--art-gray-900, #0f172a);
      letter-spacing: -0.02em;
    }

    p {
      max-width: 440px;
      margin: 10px auto 0;
      font-size: 14px;
      line-height: 1.65;
      color: var(--art-gray-600, #475569);
    }
  }

  .capability-strip {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: center;
    justify-content: center;
    padding: 0;
    margin: 20px auto 0;
    list-style: none;
  }

  .capability-item {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    color: var(--art-gray-600, #475569);
    letter-spacing: 0.01em;
  }

  .capability-icon {
    font-size: 14px;
    color: var(--art-gray-500, #64748b);
  }

  .capability-sep {
    width: 1px;
    height: 11px;
    background-color: rgb(15 23 42 / 14%);
  }

  @keyframes isoRise {
    from {
      opacity: 0;
      transform: translateY(14px);
    }

    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes isoBusFlow {
    from {
      stroke-dashoffset: 18;
    }

    to {
      stroke-dashoffset: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .iso-stage-svg,
    .iso-bus-line,
    .text-wrap {
      animation: none !important;
    }
  }

  /* 暗色模式：无缝衔接右侧 #0e1118 面板 */
  .dark .login-left-view {
    --iso-accent-soft: rgb(96 140 250 / 28%);
    --iso-guide: rgb(255 255 255 / 9%);
    --iso-guide-faint: rgb(255 255 255 / 5%);
    --iso-tick: rgb(255 255 255 / 26%);
    --iso-tick-accent: rgb(96 140 250 / 52%);
    --iso-shadow-core: rgb(0 0 0 / 48%);
    --iso-shadow-mid: rgb(0 0 0 / 20%);
    --iso-tier-shadow: rgb(0 0 0 / 34%);
    --iso-prism-shadow: rgb(43 90 224 / 30%);
    --iso-base-top-a: #1a2132;
    --iso-base-top-b: #131826;
    --iso-side-left-a: #121724;
    --iso-side-left-b: #0e121d;
    --iso-side-right-a: #0c1019;
    --iso-side-right-b: #090c14;
    --iso-edge: rgb(255 255 255 / 9%);
    --iso-rim-base: rgb(255 255 255 / 14%);
    --iso-inset-line: rgb(255 255 255 / 8%);
    --iso-slot-fill: #141a29;
    --iso-slot-stroke: rgb(255 255 255 / 16%);
    --iso-slot-active: rgb(75 119 235 / 22%);
    --iso-mid-top-a: rgb(32 41 62 / 86%);
    --iso-mid-top-b: rgb(22 29 46 / 84%);
    --iso-mid-left: rgb(20 26 42 / 82%);
    --iso-mid-left-b: rgb(15 20 33 / 86%);
    --iso-mid-right: rgb(14 19 31 / 82%);
    --iso-mid-right-b: rgb(10 14 23 / 86%);
    --iso-rim-mid: rgb(96 140 250 / 34%);
    --iso-top-top-a: #222c42;
    --iso-top-top-b: #192133;
    --iso-top-left-a: #182032;
    --iso-top-left-b: #121827;
    --iso-top-right-a: #111725;
    --iso-top-right-b: #0d111d;
    --iso-rim-top: rgb(118 158 255 / 42%);
    --iso-prism-crown-a: #b8d0ff;
    --iso-prism-crown-b: #6e95f5;
    --iso-prism-hi: #5e88f2;
    --iso-prism-mid: var(--el-color-primary, #3b69e6);
    --iso-prism-deep: #1e3788;
    --iso-prism-edge: rgb(255 255 255 / 38%);
    --iso-prism-specular: rgb(255 255 255 / 76%);
    --iso-core-fill: rgb(255 255 255 / 20%);
    --iso-core-dot: #fff;

    background-color: #0d111c;
    background-image:
      radial-gradient(ellipse 68% 58% at 48% 38%, rgb(43 90 224 / 13%) 0%, transparent 72%),
      radial-gradient(ellipse 56% 50% at 18% 12%, rgb(43 90 224 / 7%) 0%, transparent 70%);
    background-image:
      radial-gradient(
        ellipse 68% 58% at 48% 38%,
        color-mix(in srgb, var(--el-color-primary, #2b5ae0) 14%, transparent) 0%,
        transparent 72%
      ),
      radial-gradient(
        ellipse 56% 50% at 18% 12%,
        color-mix(in srgb, var(--el-color-primary, #2b5ae0) 8%, transparent) 0%,
        transparent 70%
      );
    border-right: 1px solid rgb(255 255 255 / 8%);

    .stage-grid {
      background-image:
        linear-gradient(rgb(255 255 255 / 5%) 1px, transparent 1px),
        linear-gradient(90deg, rgb(255 255 255 / 5%) 1px, transparent 1px);
    }

    .stage-vignette {
      background: linear-gradient(180deg, transparent 70%, rgb(13 17 28 / 55%) 100%);
    }

    .text-wrap h2 {
      color: #f1f5f9;
    }

    .text-wrap p {
      color: #94a3b8;
    }

    .capability-item {
      color: #94a3b8;
    }

    .capability-icon {
      color: #64748b;
    }

    .capability-sep {
      background-color: rgb(255 255 255 / 14%);
    }
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .login-left-view {
      --iso-accent-soft: color-mix(in srgb, var(--el-color-primary, #4b77eb) 32%, transparent);
      --iso-tick-accent: color-mix(in srgb, var(--el-color-primary, #4b77eb) 56%, transparent);
      --iso-prism-shadow: color-mix(in srgb, var(--el-color-primary, #4b77eb) 32%, transparent);
      --iso-slot-active: color-mix(in srgb, var(--el-color-primary, #4b77eb) 24%, #141a29);
      --iso-rim-mid: color-mix(
        in srgb,
        var(--el-color-primary, #4b77eb) 36%,
        rgb(255 255 255 / 16%)
      );
      --iso-rim-top: color-mix(
        in srgb,
        var(--el-color-primary, #4b77eb) 42%,
        rgb(255 255 255 / 22%)
      );
      --iso-prism-crown-a: color-mix(in srgb, var(--el-color-primary, #4b77eb) 62%, #fff);
      --iso-prism-crown-b: color-mix(in srgb, var(--el-color-primary, #4b77eb) 84%, #dbeafe);
      --iso-prism-hi: color-mix(in srgb, var(--el-color-primary, #4b77eb) 88%, #fff);
      --iso-prism-deep: color-mix(in srgb, var(--el-color-primary, #3b69e6) 72%, #090d16);
    }
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media only screen and (max-width: 1600px) {
    .login-left-view {
      width: 54vw;
      padding: 28px 32px 32px;

      .text-wrap h2 {
        font-size: 22px;
      }
    }
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media only screen and (max-height: 700px) {
    .login-left-view {
      padding: 20px 32px 24px;

      .text-wrap h2 {
        font-size: 20px;
      }

      .text-wrap p {
        margin-top: 6px;
        font-size: 13px;
      }

      .capability-strip {
        margin-top: 12px;
      }
    }
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media only screen and (max-width: 1180px) {
    .login-left-view,
    .dark .login-left-view {
      width: auto;
      height: auto;
      padding: 0;
      background: transparent;
      border-right: none;

      .stage-grid,
      .stage-vignette,
      .hero,
      .text-wrap,
      .logo {
        display: none;
      }
    }
  }
</style>
