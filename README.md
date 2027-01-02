<div align="center">
  <a href="https://mugsun.com/pc/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/logo-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/logo.svg" />
      <img src="https://mugsun.com/logo.svg" alt="Mugsun" width="220" />
    </picture>
  </a>

  <h1>mugsun-pc</h1>

  <p>
    <strong>Vue 3.5 + TypeScript + Vite 7 + Element Plus 企业级管理后台：后端驱动动态权限、按需插拔 AI / 二三维 GIS / Track 埋点与会话回放 / Cloud 微服务治理、国密 SM2/SM4 传输加密与严格 CSP 加固。</strong>
  </p>

  <p>
    <a href="https://github.com/mugsun/mugsun-pc/releases/latest"><img src="https://img.shields.io/github/v/release/mugsun/mugsun-pc?style=flat-square&color=1d84ff" alt="Release" /></a>
    <a href="https://github.com/mugsun/mugsun-pc/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/mugsun/mugsun-pc/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" /></a>
    <a href="https://github.com/mugsun/mugsun-pc/actions/workflows/quality-gate.yml"><img src="https://img.shields.io/github/actions/workflow/status/mugsun/mugsun-pc/quality-gate.yml?branch=main&style=flat-square&label=Quality%20Gate" alt="Quality Gate" /></a>
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.5" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/mugsun/mugsun-pc?style=flat-square&color=2ea44f" alt="License: MIT" /></a>
  </p>

  <p>
    <strong>简体中文</strong> · <a href="./README_EN.md">English</a>
    &nbsp;&nbsp;|&nbsp;&nbsp;
    <a href="https://mugsun.com/pc/">在线文档</a> ·
    <a href="https://demo.mugsun.com">在线演示（只读）</a> ·
    <a href="https://start.mugsun.com">一键生成工程</a> ·
    <a href="#60-秒快速启动">快速开始</a> ·
    <a href="#架构与目录结构">架构设计</a> ·
    <a href="https://gitee.com/mugsun/mugsun-pc">Gitee 镜像</a> ·
    <a href="./CHANGELOG.md">更新日志</a>
  </p>
  <p>公网演示站仅供访客 <code>demo</code> 只读体验，写入、上传和 AI 接口均已拦截。</p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/track/track-overview-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/readme/track-overview.png" />
    <img src="https://mugsun.com/readme/track-overview.png" alt="mugsun-pc 埋点数据概览（亮暗主题自适应）" width="100%" />
  </picture>
</p>

## 界面预览

全站内置**中英双语**与**亮暗双主题**（遵循 WCAG 2.1 AA 对比度），下方预览随 GitHub 主题自动切换：

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/pc/system-menu-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/readme/system-menu.png" />
        <img src="https://mugsun.com/readme/system-menu.png" alt="系统菜单与动态 RBAC 权限" width="100%" />
      </picture>
      <p align="center"><strong>系统菜单与动态 RBAC 权限</strong></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/pc/ai-app-orchestration-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/pc/ai-app-orchestration.png" />
        <img src="https://mugsun.com/screenshots/pc/ai-app-orchestration.png" alt="AI 应用编排与智能体工作台" width="100%" />
      </picture>
      <p align="center"><strong>AI 应用编排与智能体工作台</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/gis/gis-workspace-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/gis/gis-workspace.png" />
        <img src="https://mugsun.com/screenshots/gis/gis-workspace.png" alt="OpenLayers 二维 / Cesium 三维 GIS 工作区" width="100%" />
      </picture>
      <p align="center"><strong>OpenLayers 二维 / Cesium 三维 GIS 工作区</strong></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/codegen/gen-preview-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/codegen/gen-preview.png" />
        <img src="https://mugsun.com/screenshots/codegen/gen-preview.png" alt="低代码生成器与实时源码预览" width="100%" />
      </picture>
      <p align="center"><strong>低代码生成器与实时源码预览</strong></p>
    </td>
  </tr>
</table>

## 60 秒快速启动

> 前置条件：**Node.js >= 22.13**、**pnpm >= 11.11**，以及已在 `:8080` 启动的 [mugsun-boot](https://github.com/mugsun/mugsun-boot) 后端（首次体验也可按[快速开始指南](https://mugsun.com/guide/getting-started)用 Docker Compose 一键拉起全栈）。

### 本地开发

```bash
git clone https://github.com/mugsun/mugsun-pc.git && cd mugsun-pc
pnpm install
pnpm dev
```

启动后自动打开 `http://localhost:3006`（`/api` 自动代理至 `http://localhost:8080`），使用 `admin` 和后端初始化口令登录。

### Docker 单镜像部署（运行时注入后端地址）

```bash
# 直接拉取多架构预构建镜像（linux/amd64 · linux/arm64）
docker pull ghcr.io/mugsun/mugsun-pc:2.0.0
docker run -d -p 8088:8080 -e MUGSUN_API_UPSTREAM=http://<backend-host>:8080 ghcr.io/mugsun/mugsun-pc:2.0.0

# 或从源码本地构建
docker build -t mugsun/pc:local .
docker run -d -p 8088:8080 -e MUGSUN_API_UPSTREAM=http://<backend-host>:8080 mugsun/pc:local
```

容器内置非 root 运行的 Nginx，提供静态资源并将 `/api/xxx` 反向代理至后端 `/xxx`；通过环境变量 `MUGSUN_API_UPSTREAM` 与 `MUGSUN_CSP_MODE` 运行时注入配置，一套镜像通用于多环境。完整参数见 [Docker 部署文档](https://mugsun.com/pc/deploy-docker)。

<details>
<summary>环境变量、代理端口与本地联调 <code>@mugsun/track-web</code> 源码</summary>

- **切换后端代理地址**：修改 `.env.development` 中的 `VITE_API_PROXY_URL`（默认 `http://localhost:8080`）。
- **修改开发端口**：修改 `.env` 中的 `VITE_PORT`（默认 `3006`），并同步更新后端 `MUGSUN_FRONT_URL` 以匹配 CORS 与 OAuth 回调地址。
- **子路径部署**：设置 `.env` 中的 `VITE_BASE_URL`（如 `/admin/`），静态部署时执行 `pnpm build` 并将 `dist/` 挂载至任意 Web 服务器。
- **本地联调埋点 SDK**：默认依赖 npm 上的 `@mugsun/track-web@1.0.0`。如需调试本地 [mugsun-track](https://github.com/mugsun/mugsun-track) 源码，将其克隆至同级目录后执行：

```bash
pnpm link ../mugsun-track
```

> 或在 `pnpm-workspace.yaml` 的 `overrides` 中临时加入 `'@mugsun/track-web': 'link:../mugsun-track'` 后执行 `pnpm install`。

</details>

## 内置 4 套业务页面模板与 8 组合像素级视觉自检

用 `pnpm run gen:module` 的 `--layout` 选择模板，一次生成页面、弹窗、API 封装、中英文文案和单测。

| 模板            | 适用场景                                               |
| --------------- | ------------------------------------------------------ |
| `crud`          | 搜索列表，新增、编辑和删除记录                         |
| `tree-table`    | 按分类树筛选表格数据                                   |
| `master-detail` | 选中列表记录，在旁边查看详情                           |
| `cockpit`       | 指标摘要看板，展示记录总数、本页条数、总页数和每页条数 |

先预览生成文件和截图计划，两条命令均不写文件。

```sh
pnpm run gen:module --name purchase-order --domain system \
  --title 采购订单 --en "Purchase Order" --layout crud --dry-run
pnpm run verify:visual --route /system/purchase-order --dry-run
```

去掉 `--dry-run` 生成文件。接好接口、路由、菜单与权限，启动开发服务，再实跑视觉自检。受保护页面需加 `--login` 手动登录。

自检按 **中文 / 英文 × 亮色 / 暗色 × 1440×900 / 390×844** 生成 8 张 PNG。
脚本检查横向溢出、坏图、移动端点击区域、空白页与路由跳转，将结果写入 `report.json`。
打开截图即可逐张复核排版细节。

用 `--route '/gis/lab?code=poi'` 精确定位 GIS 实验室场景，省略 `?code=` 时只检查路由路径。
默认 `--dpr=1`。加 `--dpr=2` 后，CSS 视口保持不变，桌面图为 2880×1800，移动图为 780×1688。

## 架构与目录结构

```mermaid
flowchart LR
    browser["浏览器<br/>Vue 3.5 · Pinia · @mugsun/track-web"]
    vite["Vite 开发服务器<br/>:3006 (/api 代理)"]
    nginx["非 Root Nginx 容器<br/>:8080 (CSP · 安全头)"]
    api["mugsun-boot API<br/>:8080 (/auth/info · RBAC · 业务接口)"]

    browser -->|"本地开发"| vite
    browser -->|"生产部署"| nginx
    vite -->|"/api -> /"| api
    nginx -->|"/api -> /"| api
```

- **后端驱动零硬编码权限**：前端不存放静态权限树，侧边栏路由与按钮权限码均由后端 `/auth/info` 动态下发；登出或切换租户时自动清空字典、路由与内存态传输密钥，杜绝跨租户串态。
- **内置可观测自举**：控制台自身已集成 `@mugsun/track-web`（`1.0.0`），启动后即可在「埋点分析」看板中直接查看控制台真实访问与性能数据。

| 目录 | 职责说明 |
| --- | --- |
| `src/` | 登录鉴权、动态路由、`useCrud` / `useTable` / `useDict` 组合式底座、国密加密与核心管理视图 |
| `modules/ai/` | AI 智能中心 · 26 条子路由，55 个 SFC |
| `modules/gis/` | GIS 工作台与实验室 · 6 条子路由，25 个 SFC |
| `modules/track/` | Track 埋点分析与回放 · 13 条子路由，32 个 SFC |
| `modules/cloud/` | Cloud 微服务治理 · 4 条子路由，14 个 SFC，仅搭配 `mugsun-cloud` 微服务后端启用 |
| `e2e/` `e2e-ui/` `e2e-smoke/` `e2e-csp/` | 42 套 Playwright 自动化测试（功能 E2E、四态 UI 自检、真链路黄金冒烟、严格 CSP 验证） |
| `docker/` `scripts/ci/` | 非 root Nginx 模板、CSP 响应头生成器、产物体积预算与零 `eval` CI 守卫 |

子路由按各模块 `routes.ts` 中的 `children` 统计，不含父路由。SFC 统计模块目录下的所有 `.vue` 文件，含子组件。

## 核心模块与按需插件

| 模块 | 装配方式 | 核心能力与页面 |
| --- | --- | --- |
| **系统管理与 RBAC** | 核心内置 | 用户、角色、菜单、顶部导航、部门、岗位、系统/业务字典、参数、行政区划、节假日、序列号与 267 枚离线图标 |
| **多租户运营** | 核心内置 | 租户管理、租户套餐、租户数据源与跨租户客户端状态隔离 |
| **工作流与低代码** | 核心内置 | 可视化流程设计器（支持 AI 审批节点）、审批中心、待办工作台、表单设计器、数据建模与在线代码生成 |
| **开放平台与运维监控** | 核心内置 | OAuth2 客户端/授权调试、API 密钥、对象存储、短信与多渠道通知模板、定时任务、操作/登录/错误日志与限流规则 |
| **AI 智能中心**（`modules/ai`） | 按需插拔 | 多模型与密钥托管、知识库向量检索、应用编排画布、提示词、MCP 工具、数据集、用量配额账单与悬浮对话助手（[文档](https://mugsun.com/pc/ai-center)） |
| **二三维 GIS 工作台**（`modules/gis`） | 按需插拔 | OpenLayers 2D 与 Cesium 3D 融合工作区、底图服务商、图层样式、场景管理与空间分析实验台（[文档](https://mugsun.com/pc/gis)） |
| **埋点与会话回放**（`modules/track`） | 按需插拔 | 数据概览、漏斗、留存、访问路径、Web Vitals 性能、错误问题单 + SourceMap 堆栈还原、自然语言问数据与 `rrweb` 回放 |
| **Cloud 微服务治理**（`modules/cloud`） | 仅搭配 `mugsun-cloud` | 服务概览、流量治理、安全与可观测性 |

**4 个可选模块**均支持构建期裁剪。将对应开关设为 `false` 后重新构建，或删除 `modules/` 下对应目录。
运行时还需 `/auth/info` 下发的对应能力为 `true`。
Cloud 仅在搭配 `mugsun-cloud` 微服务后端且收到 `cloudEnabled: true` 时启用，单体版 `mugsun-boot` 下保持关闭。

```ini
VITE_ENABLE_GIS = true
VITE_ENABLE_TRACK = true
VITE_ENABLE_AI = true
VITE_ENABLE_CLOUD = true
```

`pnpm run check:module-pruning` 保留模块目录，验证 6 种构建组合，包括全开、全关，以及分别只关闭 AI、GIS、Track、Cloud。

## 安全与质量工程

| 维度 | 工程守卫与量化基线 |
| --- | --- |
| **国密传输与身份加固** | 登录/改密支持 **SM2** 公钥加密（失败即 fail-closed 拒降明文）；接口负载支持 **SM4-GCM** 加密（密钥由 `/api/crypto/bootstrap` 下发至纯内存，登出/切租户即焚）；内置 5 类行为验证码与全量 `DOMPurify` 富文本净化 |
| **严格 CSP 与零 `eval` 守卫** | Nginx 支持 `report-only` / `enforce` CSP 与全套安全响应头（[CSP 文档](https://mugsun.com/pc/csp)）；CI 运行 `scripts/ci/check-dist-no-eval.sh` 禁止入口及 `vue-i18n` chunk 含 `eval`/`new Function`/`Function(`（第三方白名单附内容指纹防假冒），并跑容器级 CSP E2E |
| **单测、属性与变异测试** | Vitest 单元与 `fast-check` 属性测试 + **StrykerJS** 增量变异测试（核心 HTTP 错误与语言处理模块断路阈值 `>= 90%`） |
| **四态 Playwright UI 自检** | `pnpm test:ui-check` 无需后端即可离线巡检 **中文 / 英文 × 亮色 / 暗色** 四象限下的表单空提交、弹窗布局与可见性回归（[UI 自检文档](https://mugsun.com/pc/ui-check)） |
| **产物体积预算与供应链审计** | `scripts/ci/check-dist-budget.sh` 强制入口 JS `<= 260 KiB` gzip、首屏预加载总 JS `<= 380 KiB` gzip、禁止首屏拉入 `highlight.js`、禁止 CSS 泄露未编译 `:deep(`；CI 同步执行 AST 语义按钮巡检、跨仓图标/权限契约校验、Trivy 与 Semgrep SAST |

## 常用开发与验证命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动 Vite 开发服务器（`:3006`，自动打开浏览器） |
| `pnpm build` | 预生成自动导入声明、执行 `vue-tsc --noEmit` 类型检查后再构建生产产物到 `dist/` |
| `pnpm typecheck` / `pnpm lint` | 自动预生成声明后执行 TypeScript 类型检查与 ESLint 架构/风格规则检查 |
| `pnpm test` | 运行全部 Vitest 单元测试与属性测试 |
| `pnpm test:mutation` | 对核心 HTTP 模块运行 StrykerJS 变异测试 |
| `pnpm test:ui-check` | 运行无后端四态 Playwright 界面自检 |
| `pnpm test:smoke` / `pnpm test:e2e` | 运行无头真链路黄金冒烟测试 / 全量 Playwright 端到端测试 |
| `pnpm check:dist-eval` / `pnpm check:dist-budget` | 校验生产产物零 `eval` 与首屏体积预算（`<= 260 KiB` 入口 gzip） |
| `pnpm gen:api` | 从运行中的 `mugsun-boot` OpenAPI 规范生成 `src/types/api/openapi.d.ts` |

> 本地开发需连接 `mugsun-boot` 或 `mugsun-cloud`，本仓库不提供独立的 mock 后端。

## Mugsun 开源生态

| 仓库 | 版本 | 定位 |
| --- | --- | --- |
| [mugsun-boot](https://github.com/mugsun/mugsun-boot) | `v2.0.0` | Spring Boot 4 + JDK 25 模块化后端（权限、多租户、工作流、埋点、GIS、AI，六库方言） |
| **[mugsun-pc](https://github.com/mugsun/mugsun-pc)** | **`v2.0.0`** | **Vue 3.5 + Vite 7 + Element Plus 管理后台，动态菜单权限与亮暗双主题** |
| [mugsun-core](https://github.com/mugsun/mugsun-core) | `v2.0.0` | Maven Central 公共基座（JDK 25 BOM + 零 Spring 工具包 + 17 个 Spring Boot 4 Starter） |
| [mugsun-track](https://github.com/mugsun/mugsun-track) | `v1.0.0` | 自托管浏览器埋点 SDK（`@mugsun/track-web`，行为、Web Vitals、错误与会话回放） |
| [mugsun-uniappx-ui](https://github.com/mugsun/mugsun-uniappx-ui) | `v1.1.4` | 原生 uni-app x 蒸汽模式五端 UI 组件库（151 个组件 + 9 套场景模板） |
| [mugsun-docs](https://github.com/mugsun/mugsun-docs) | `v2.0.0` | 双语文档站 [mugsun.com](https://mugsun.com/) 与 `llms.txt` 源码 |
| [mugsun-skills](https://github.com/mugsun/mugsun-skills) | `v2.0.0` | 19 套 Agent Skills + 统一 MCP 与实时钩子（规划、设计、多库迁移、蒸汽 UI、TDD、巡检与审查） |

> ⭐ **100% MIT 开源，无加密包、无商业墙。** 如果这个项目帮你的团队省下了搭建与踩坑时间，欢迎点亮右上角的 **Star**，或在 [Issues](https://github.com/mugsun/mugsun-pc/issues) 提出建议与需求。

## 致谢、贡献与许可

- 本项目前端界面基座衍生自开源项目 [art-design-pro](https://github.com/Daymychen/art-design-pro)（MIT），完整第三方版权与字体/图标归属声明见 [NOTICE](./NOTICE)。
- 提交 PR 前请阅读[贡献指南](./CONTRIBUTING.md)；安全漏洞请按 [SECURITY.md](https://github.com/mugsun/.github/blob/main/SECURITY.md) 私下报告，切勿开启公开 Issue。
- 本项目采用 [MIT](./LICENSE) 协议开源。
