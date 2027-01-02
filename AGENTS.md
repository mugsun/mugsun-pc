# AGENTS.md — mugsun-pc

本文件写给在本仓工作的开发者和 AI 助手。内容以本仓代码为准；与代码不一致时以代码为准，并请顺手修正本文件。

## 仓库是什么

PC 管理台（Vue 3 + Vite + Element Plus + TypeScript），对接 mugsun-boot。版本和 pnpm 版本分别见根 `package.json` 的 `version` 与 `packageManager`。

本仓**没有** Flyway 或 Java 实体；后端约定见 mugsun-boot / mugsun-core 的 `AGENTS.md`。

## AI 一键启动与页面交付工作流

使用 Node ≥ 22.13 和仓库指定的 pnpm。首次运行先执行 `pnpm install`。在仓库根目录运行 `pnpm dev`，保持开发服务运行（默认 `http://127.0.0.1:3006`）。另开终端执行以下命令。

```sh
pnpm run gen:module --name purchase-order --domain system --title 采购订单 --en "Purchase Order" --layout crud --dry-run
pnpm run gen:module --name purchase-order --domain system --title 采购订单 --en "Purchase Order" --layout crud
pnpm run prepare:dts
pnpm exec eslint --fix src/views/system/purchase-order src/api/purchase-order.ts tests/unit/system/purchase-order.test.ts
pnpm exec stylelint --fix "src/views/system/purchase-order/**/*.vue"
pnpm exec vitest run tests/unit/system/purchase-order.test.ts
pnpm run check:wild-buttons
```

`--layout` 可选 `crud`、`tree-table`、`master-detail`、`cockpit`。生成器写入页面、弹窗、API、双语文案和单测。按项目模式接入路由、菜单、权限和接口，确认测试账号可访问目标页后再截图。

```sh
pnpm run verify:visual --route /system/purchase-order --dry-run
pnpm run verify:visual --route /system/purchase-order --base-url http://127.0.0.1:3006 --out /tmp/visual-check --login
pnpm run verify:visual --route /auth/login --interactive --out test-results/visual-login
```

仅用中性测试数据。`--login` 在独立窗口等待手动登录（120 秒），公开页可去掉。路由写路径，脚本自动加 `#`。GIS 实验室可用 `--route '/gis/lab?code=poi'` 精确匹配场景。预演不写文件。输出用独立目录，避免 `..` 和符号链接。重复运行会替换同名文件。

默认 `--dpr=1`。用 `--dpr=2` 保持 CSS 视口不变，生成 2880×1800 桌面图和 780×1688 移动图。

优先启动 Playwright Chromium。若启动失败，依次尝试 `CHROME_PATH` 指定的可执行文件绝对路径、macOS 应用目录的 Google Chrome 和 Linux 常见系统路径。均不可用时执行 `pnpm exec playwright install chromium`。

实跑检查中英文、明暗色与 1440×900、390×844 共 8 组。按 `report.json` 中的 `screenshot` 查看本次 PNG，`routeId` 用于比对路由，不记录原始地址。每组 `metrics` 只保存测量值和计数。

- 跳转、空白、控制台错误、未捕获异常或 HTTP 4xx/5xx 均会失败。`failedRequests` 只统计 5xx。
- 页面比视口宽超过 1px 时报告横向溢出。检查可见坏图和正文中的 `undefined`、`NaN`、`[object Object]`、未替换的双花括号占位符。暗色下检查宽大于 120px 且高大于 48px、RGB 各通道均超过 240 的不透明纯色背景。
- 宽度不超过 430px 时测量可交互的 `button`、`a` 和 `.btn` 根节点，任一边小于 36px 或文字可选中均会失败。登录页移动端按钮和标签至少留 40px 点击高度。
- 加 `--interactive` 后先截图，登录页点击短信标签再按左方向键返回账号。无标签的登录页、注册页和忘记密码页尝试切换主题再还原。只操作指定控件，不提交表单或发短信。其他路由、跳转或无适用控件时记录 `checks.interaction = skipped`，交互失败保留截图。按下方界面清单继续检查空提交、重试和键盘操作。

## 目录分层

| 路径 | 作用 |
| --- | --- |
| `src/views/` | 页面（`system`、`auth`、`dashboard`、`exception`、`index`、`outside` 等） |
| `src/api/` | 接口封装（按资源拆文件，部分有子目录如 `dict/`、`role/`、`user/`；走 `@/utils/http`） |
| `src/router/` | 路由 |
| `src/config/` | `AppConfig` 与 `setting` 默认配置 |
| `src/types/` | 类型定义（含 `gen:api` 生成的 `types/api/openapi.d.ts`） |
| `src/directives/`、`src/enums/`、`src/plugins/`、`src/assets/` | 指令、枚举、插件、静态资源 |
| `src/mock/` | 仅演示数据（`json`、`temp`、`upgrade`），**不是**接口 mock 层 |
| `src/components/` | 通用组件（`core/`、`business/`） |
| `src/hooks/core/` | 组合式逻辑（`useCrud`、`useAuth`、`useDict` 等） |
| `src/store/modules/` | Pinia 模块（`user`、`menu`、`setting` 等） |
| `src/locales/langs/` | `zh.json` / `en.json` |
| `src/utils/http/` | Axios 封装（Token、401、去重、下载） |
| `modules/` | 可选模块 `ai`、`gis`、`track`、`cloud`（仅搭配 `mugsun-cloud` 启用）。**不是** workspace 包：构建期由 `src/modules/flags.ts` 开关（`VITE_ENABLE_*`），vite 别名按目录是否存在接入（`vite.config.ts` 的 `@/gis`、`@/api/gis`、`@/views/track` 等）；删除目录即可去掉 |

接口基址：`import.meta.env.VITE_API_URL`（见 `src/utils/http/index.ts`）。

## 命名与写法

- 新列表页优先复用 `useCrud`（`src/hooks/core/useCrud.ts`）：列表 + 弹窗 + 删除 + 保存。
  - 参数：`listApi`（必填）、`saveApi`（新增与编辑共用一个端点）、`removeApi`、`columnsFactory`、`apiParams`（默认 `{ pageNum: 1, pageSize: 20 }`）、`paginationKey`、`idKey`、`label`、`rowName`、`responseAdapter`、`serverSuccess`。
  - 返回：`useTable` 的全部返回，外加 `dialogVisible`、`dialogType`、`currentRow`、`showDialog`、`handleDelete`、`handleSubmit`。
  - 默认适配 MyBatis-Flex 分页体（`records` / `totalRow`），也兼容纯数组和 `pageNumber` / `pageSize`。
  - 删除后页码会回退、新增回首页、编辑保持当前页。
  - 最小示例（参考 `src/views/system/param/index.vue`）：
    ```ts
    const { showDialog, fetchData, replaceSearchParams } = useCrud({
      listApi: fetchParamPage,
      saveApi: fetchSaveParam,
      removeApi: fetchRemoveParam,
      columnsFactory,
      label: t('pages.system.param.label'),
      rowName: (row) => row.paramName
    })
    ```
- API 函数放在 `src/api/<资源>.ts` 或其子目录，命名常见 `fetchXxx` / `fetchSaveXxx` / `fetchRemoveXxx`（个别例外如 `unlockLoginAccount`）；页面通过 `@/api/...` 引用。
- 文案走 i18n，不要只写死中文：
  - 语言包是 `src/locales/langs/zh.json` 与 `en.json`（Element Plus 语言包在 `src/locales/element.ts`），嵌套 camelCase 分组：页面放 `pages.<模块>.<页面>`，通用放 `common`。
  - 脚本里用 `$t`（from `@/locales`），组件里用 `useI18n().t`。
  - 改 UI 文案时 zh / en **一起改**。`tests/unit/locales/` 有消息编译和英文不含中文字符的单测；zh/en key 是否一一对应需要自查。
- 暗色与主题读 `setting` store / `AppConfig`（`src/config/`）；改样式时要覆盖暗色。

## 租户与权限（前端侧）

- 登录态、token 与 `logOut` 在 `src/store/modules/user.ts`；`useAuth`（`src/hooks/core/useAuth.ts`）只管按钮权限 `hasAuth`。请求由 http 拦截器带 Token。
- 菜单与按钮权限以后端下发为准；不要在前端硬编码「跳过权限」。
- 租户切换、跨租户能力以后端会话为准；不要伪造或依赖请求头绕过后端校验。

## UI 验收（改界面时必做）

只读代码不算通过。改界面的 PR 必须逐项完成 `.github/pull_request_template.md` 的「界面自查清单」：每项附截图，或写明不适用的原因，否则视为阻塞。清单以模板为准，这里不另抄一份。

- 审阅者至少亲自看空着提交、英文、暗色、390px 四种状态。
- CI 的 `UI self-check` 只覆盖 1440px 宽，**不覆盖 390px**，窄屏必须手动自查。

## 组件速查

| 需求                 | 位置                                                |
| -------------------- | --------------------------------------------------- |
| HTTP 客户端          | `src/utils/http`                                    |
| CRUD 样板            | `src/hooks/core/useCrud.ts`                         |
| 国密相关工具         | `src/utils/gm.ts`                                   |
| 验证码               | `src/utils/captcha/`、`src/components/core/captcha` |
| 布局 / 表格 / 表单   | `src/components/core/{layouts,tables,forms}`        |
| 埋点 / GIS / AI 页面 | `modules/{track,gis,ai}/views`                      |

## 测试与构建

```bash
pnpm install
pnpm run typecheck          # prepare:dts + vue-tsc --noEmit（干净仓库可直跑）
pnpm run test               # vitest run
pnpm run build              # typecheck + vite build（类型失败不产出脏 dist/）
pnpm run test:e2e           # playwright
pnpm run test:smoke         # 无头真链路黄金冒烟（playwright.smoke.config.ts，零 mock 校验登录/WS/核心页/登出）
pnpm run test:patrol        # 无头全菜单体检爬虫（遍历已授权菜单，默认输出 e2e-smoke/.patrol-report.json）
pnpm run test:mutation      # StrykerJS 增量变异测试（可加 --mutate <路径> 定向扫描）
pnpm run test:e2e:captcha-on # 开启验证码的 e2e
pnpm run test:ui-check      # playwright.ui.config.ts
pnpm run check:cdc          # 跨仓权限码与离线图标一致性校验
pnpm run check:wild-buttons # Vue SFC AST 交互按钮语义校验
pnpm run check:security     # Trivy + Semgrep 双仓安全扫描
pnpm run lint
pnpm run fix                # eslint --fix
pnpm run dev                # vite --open
pnpm run dev:e2e            # 3007 端口，供 e2e 使用
pnpm run gen:api            # 需本地 8080 已运行 boot，生成 src/types/api/openapi.d.ts
pnpm run commit             # cz-git 交互式提交
pnpm run clean:dev
```

`pnpm run test:e2e:csp`（`playwright.csp.config.ts` / `e2e-csp/`）须对 nginx 镜像跑；CI 的 `csp-e2e` job 用 `scripts/ci/run-csp-e2e.sh` 起 compose（enforce + 关验证码）并上传 `test-results/csp/`。

Build job 在 `vite build` 后跑 `scripts/ci/check-dist-no-eval.sh`：入口与 vue-i18n/@intlify chunk 禁止 `new Function`/`eval(`/`Function(`；Cesium、form-create、echarts、hogan、source-map-js 按 chunk 前缀白名单放行，且须通过内容指纹（防假冒前缀）。负向夹具见 `scripts/ci/fixtures/dist-no-eval/`。

Build job 在依赖安装前跑 `scripts/ci/check-offline-icons-vs-boot.sh`：稀疏 checkout `mugsun-boot` 种子 SQL，抽出菜单 `prefix:name`，须被 `scripts/offline-icons.extra.txt` ∪ `src/assets/icons/offline-icons.json` 覆盖；缺失打印清单并失败。本地：`BOOT_DIR=../mugsun-boot scripts/ci/check-offline-icons-vs-boot.sh`（默认 `BOOT_REF=origin/main`，也可指定提交）。`ICON_PREFIXES` 与 `tests/unit/offline-icons.test.ts` 的 `KNOWN_ICON_PREFIXES` 对齐。boot 改种子图标后先改 `scripts/offline-icons.extra.txt`，再跑 `scripts/gen-offline-icons.mjs` 并提交 JSON。

`docker/compose.csp-e2e.yml` 为 **仅 CI/本地脚本** 叠加层：`MUGSUN_CSP_MODE=enforce`、`MUGSUN_CAPTCHA_ENABLED=false`，且脚本会 SQL 清平台 admin 的 `must_change_password`——**不要**把这套当成生产默认。

埋点 SDK：默认依赖 npm `@mugsun/track-web`（1.0.0 体系），直接 `pnpm install` 即可。联调 SDK 源码时可选 `pnpm link ../mugsun-track` 或 `.npmrc` 里 `@mugsun/track-web=link:../mugsun-track`。

问数据：`/track/ask` → `POST /api/system/track/ask`（appKey+question+days?）。读 `sys:track-ask:list`；出参含 metrics/series/table/replays；相关回放跳 `/track/replay?sessionId&appKey`。默认真 API；DEV 仅 `VITE_TRACK_ASK_MOCK=true` 走本地 mock。与 AI dataset 问数无关。

错误问题单：`/track/error-issue` → `/api/system/track/error-issues*`（与 `/errors*` 分开）。读复用 `sys:track-error:list`，写 `sys:track-error-issue:edit`；组内事件仍走 `errors/detail`。

pre-commit：`.husky/pre-commit` 使用 `pnpm exec lint-staged --no-stash`（**不要**改回会建 stash 的默认行为）。`package.json` 的 `lint:lint-staged` 脚本也已带 `--no-stash`。

## 提交与合并

- Conventional Commits，主题中文，不超过 50 字，不用 emoji；详见 `.github/COMMIT_CONVENTION.md`。
- `CHANGELOG.md` 写在 `## [Unreleased]` 下，**每行不超过 80 字**。
- 不用 `git stash`；切换工作优先使用 `git worktree`。
- 本地验收通过并提交到 `main` 后，直接 `git push origin main` 推送远程，无需再次确认；严禁 force push。
- 合入 `main` 前须确保所有必需 CI 检查通过；禁止 force push。
- 登录 / 验证码 / 加解密 / 新依赖 / CI workflow 属于敏感改动，合入前须经过安全审查。
