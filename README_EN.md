<div align="center">
  <a href="https://mugsun.com/en/pc/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/logo-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/logo.svg" />
      <img src="https://mugsun.com/logo.svg" alt="Mugsun" width="220" />
    </picture>
  </a>

  <h1>mugsun-pc</h1>

  <p>
    <strong>Enterprise Vue 3.5 + TypeScript + Vite 7 + Element Plus admin console with backend-driven RBAC, pluggable AI / 2D–3D GIS / Track analytics &amp; replay / Cloud governance, SM2/SM4 transport crypto, and strict CSP.</strong>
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
    <a href="./README.md">简体中文</a> · <strong>English</strong>
    &nbsp;&nbsp;|&nbsp;&nbsp;
    <a href="https://mugsun.com/en/pc/">Docs</a> ·
    <a href="https://demo.mugsun.com">Live Demo (read-only)</a> ·
    <a href="https://start.mugsun.com">Generate a Project</a> ·
    <a href="#60-second-quick-start">Quick Start</a> ·
    <a href="#architecture--layout">Architecture</a> ·
    <a href="https://gitee.com/mugsun/mugsun-pc">Gitee Mirror</a> ·
    <a href="./CHANGELOG.md">Changelog</a>
  </p>
  <p>The public demo is read-only. Writes, uploads and AI requests are blocked for the <code>demo</code> account.</p>
</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/track/track-overview-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/readme/track-overview-en.png" />
    <img src="https://mugsun.com/readme/track-overview-en.png" alt="mugsun-pc analytics overview dashboard (light &amp; dark theme)" width="100%" />
  </picture>
</p>

## Visual Showcase

Built-in **English / Chinese** i18n and **WCAG 2.1 AA light & dark themes** — every preview below adapts automatically to your GitHub color scheme:

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/pc/system-menu-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/readme/system-menu.png" />
        <img src="https://mugsun.com/readme/system-menu.png" alt="System RBAC &amp; Dynamic Menus" width="100%" />
      </picture>
      <p align="center"><strong>System RBAC &amp; Dynamic Menus</strong></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/pc/ai-app-orchestration-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/pc/ai-app-orchestration.png" />
        <img src="https://mugsun.com/screenshots/pc/ai-app-orchestration.png" alt="AI App Orchestration Studio" width="100%" />
      </picture>
      <p align="center"><strong>AI App Orchestration Studio</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/gis/gis-workspace-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/gis/gis-workspace.png" />
        <img src="https://mugsun.com/screenshots/gis/gis-workspace.png" alt="2D OpenLayers &amp; 3D Cesium GIS Workspace" width="100%" />
      </picture>
      <p align="center"><strong>2D OpenLayers &amp; 3D Cesium GIS Workspace</strong></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="https://mugsun.com/screenshots/codegen/gen-preview-dark.png" />
        <source media="(prefers-color-scheme: light)" srcset="https://mugsun.com/screenshots/codegen/gen-preview.png" />
        <img src="https://mugsun.com/screenshots/codegen/gen-preview.png" alt="Low-Code Generator &amp; Live Code Preview" width="100%" />
      </picture>
      <p align="center"><strong>Low-Code Generator &amp; Live Code Preview</strong></p>
    </td>
  </tr>
</table>

## 60-Second Quick Start

> Prerequisites: **Node.js >= 22.13**, **pnpm >= 11.11**, and a running [mugsun-boot](https://github.com/mugsun/mugsun-boot) backend on `:8080` (for a zero-install full-stack trial, follow the Docker Compose walkthrough in [Getting Started](https://mugsun.com/en/guide/getting-started)).

### Local Development

```bash
git clone https://github.com/mugsun/mugsun-pc.git && cd mugsun-pc
pnpm install
pnpm dev
```

Your browser opens `http://localhost:3006` (forwarding `/api` to `http://localhost:8080`). Sign in as `admin` with the initial password configured on your backend.

### Docker Deployment (Runtime Upstream Injection)

```bash
# Pull the prebuilt multi-arch image (linux/amd64 · linux/arm64)
docker pull ghcr.io/mugsun/mugsun-pc:2.0.0
docker run -d -p 8088:8080 -e MUGSUN_API_UPSTREAM=http://<backend-host>:8080 ghcr.io/mugsun/mugsun-pc:2.0.0

# Or build locally from source
docker build -t mugsun/pc:local .
docker run -d -p 8088:8080 -e MUGSUN_API_UPSTREAM=http://<backend-host>:8080 mugsun/pc:local
```

The container runs a non-root Nginx serving static assets and proxying `/api/xxx` to `/xxx` on the backend. Because `MUGSUN_API_UPSTREAM` and `MUGSUN_CSP_MODE` are injected at container startup, a single image promotes cleanly across staging and production. See [Docker Deployment](https://mugsun.com/en/pc/deploy-docker) for full options.

<details>
<summary>Environment variables, proxy tuning &amp; local <code>@mugsun/track-web</code> SDK linking</summary>

- **Custom backend URL**: Edit `VITE_API_PROXY_URL` in `.env.development` (default `http://localhost:8080`).
- **Custom dev port**: Change `VITE_PORT` in `.env` (default `3006`) and update `MUGSUN_FRONT_URL` on `mugsun-boot` so CORS and OAuth callbacks match.
- **Sub-path hosting**: Set `VITE_BASE_URL` in `.env` (e.g. `/admin/`), run `pnpm build`, and serve `dist/` behind any static server with the same `/api` proxy rule.
- **Developing against local tracking SDK source**: The console consumes `@mugsun/track-web@1.0.0` from npm by default. To link local [mugsun-track](https://github.com/mugsun/mugsun-track) source cloned alongside this repo:

```bash
pnpm link ../mugsun-track
```

> Or temporarily add `'@mugsun/track-web': 'link:../mugsun-track'` under `overrides` in `pnpm-workspace.yaml` and run `pnpm install`.

</details>

## 4 Built-in Page Templates and 8 Pixel-Level Visual Checks

Choose a template with the `--layout` option of `pnpm run gen:module`. The generator creates a page, dialog, API wrapper, Chinese and English messages, and unit tests.

| Template | Use it for |
| --- | --- |
| `crud` | Searchable lists with create, edit and delete actions |
| `tree-table` | Filtering a table by a category tree |
| `master-detail` | Inspecting a selected record alongside the list |
| `cockpit` | A metrics dashboard summarizing total records, rows on this page, page count and page size |

Preview the files and screenshot plan without writing files.

```sh
pnpm run gen:module --name purchase-order --domain system \
  --title 采购订单 --en "Purchase Order" --layout crud --dry-run
pnpm run verify:visual --route /system/purchase-order --dry-run
```

Omit `--dry-run` to generate the files. Connect the API, route, menu and permissions. Start the dev server, then run the visual check with `--login` for protected pages.

The checker captures **8 PNGs** across Chinese and English, light and dark themes, and two viewports (1440×900 and 390×844). It checks for overflow, broken images, small mobile tap targets, blank views and navigation errors, then writes `report.json`. Review the PNGs for layout details.

Use `--route '/gis/lab?code=poi'` for an exact GIS lab scene or omit the query to match the path alone. The default is `--dpr=1`. With `--dpr=2`, CSS viewports stay the same and PNGs measure 2880×1800 on desktop and 780×1688 on mobile.

## Architecture & Layout

```mermaid
flowchart LR
    browser["Browser<br/>Vue 3.5 · Pinia · @mugsun/track-web"]
    vite["Vite Dev Server<br/>:3006 (/api proxy)"]
    nginx["Non-Root Nginx Container<br/>:8080 (CSP · Security Headers)"]
    api["mugsun-boot API<br/>:8080 (/auth/info · RBAC · Domain APIs)"]

    browser -->|"development"| vite
    browser -->|"production"| nginx
    vite -->|"/api -> /"| api
    nginx -->|"/api -> /"| api
```

- **Backend-driven RBAC**: Zero permission matrices live in client code. Sidebar routes and button permission codes are issued dynamically by `/auth/info`; signing out or switching tenants wipes dictionary caches, routes, and in-memory transport keys to prevent cross-tenant leakage.
- **Self-instrumented analytics**: The console ships with `@mugsun/track-web` (`1.0.0`) wired in, so the Tracking dashboards immediately surface real traffic, Web Vitals, and session replays from the console itself.

| Directory | Contents |
| --- | --- |
| `src/` | Auth & token lifecycle, dynamic router, `useCrud` / `useTable` / `useDict` composables, SM2/SM4 crypto & core admin views |
| `modules/ai/` | AI Center · 26 child routes, 55 SFCs |
| `modules/gis/` | GIS workspace and lab · 6 child routes, 25 SFCs |
| `modules/track/` | Track analytics and replay · 13 child routes, 32 SFCs |
| `modules/cloud/` | Cloud governance · 4 child routes, 14 SFCs · requires the `mugsun-cloud` microservices backend |
| `e2e/` `e2e-ui/` `e2e-smoke/` `e2e-csp/` | 42 Playwright specs covering full E2E, 4-matrix UI self-checks, zero-mock golden smoke & strict CSP verification |
| `docker/` `scripts/ci/` | Non-root Nginx templates, CSP header generator, dist bundle budget & zero-`eval` CI guards |

Child routes exclude the parent in each module’s `routes.ts`. SFC counts include every `.vue` file in the module, including nested components.

## Core Modules & Pluggable Domain Plugins

| Module | Mode | Capabilities & Views |
| --- | --- | --- |
| **System & RBAC** | Core built-in | Users, roles, menus, top nav, departments, posts, system/business dicts, params, regions, holidays, serial numbers & 267 offline icons |
| **Multi-Tenancy** | Core built-in | Tenant lifecycle, tenant packages, tenant datasources & strict client-side cross-tenant state isolation |
| **Workflow & Low-Code** | Core built-in | Visual flow designer (with AI approval nodes), approval center, todo workbench, form designer, data modeling & live codegen |
| **Open Platform & Ops** | Core built-in | OAuth2 clients & consent debugger, API keys, OSS storage, SMS & multi-channel templates, scheduled jobs, audit/login/error logs & rate limits |
| **AI Center** (`modules/ai`) | Opt-in plugin | Multi-provider models & encrypted secrets, vector knowledge bases, app orchestration canvas, prompts, MCP tools, datasets, billing & chat drawer ([Docs](https://mugsun.com/en/pc/ai-center)) |
| **2D/3D GIS** (`modules/gis`) | Opt-in plugin | Unified OpenLayers 2D & Cesium 3D workspace, basemap providers, layer styling, scene management & spatial analysis lab ([Docs](https://mugsun.com/en/pc/gis)) |
| **Analytics & Replay** (`modules/track`) | Opt-in plugin | Overview, funnels, retention, user journeys, Web Vitals, error issue triage + source-map stack restore, natural-language Ask & `rrweb` session replay |
| **Cloud governance** (`modules/cloud`) | Only with `mugsun-cloud` | Service overview, traffic, security and observability |

All **four optional modules** support build-time pruning. Set a flag to `false` and rebuild to exclude that module, or remove its directory under `modules/`. At runtime the matching capability in `/auth/info` must also be `true`. Cloud requires `cloudEnabled: true` from the `mugsun-cloud` microservices backend. It stays off with `mugsun-boot`.

```ini
VITE_ENABLE_GIS = true
VITE_ENABLE_TRACK = true
VITE_ENABLE_AI = true
VITE_ENABLE_CLOUD = true
```

`pnpm run check:module-pruning` checks six builds with the module directories in place. It tests all four on, all four off and each module off individually.

## Security & Quality Engineering

| Pillar | Enforced Controls & Verified Baselines |
| --- | --- |
| **SM2 / SM4 Transport Crypto & XSS Defense** | **SM2** password encryption on sign-in/password change (fail-closed, never falls back to plaintext); **SM4-GCM** payload encryption bootstrapped into memory via `/api/crypto/bootstrap` and purged on logout/tenant switch; 5 behavioral captcha modes & `DOMPurify` on all `v-html` sinks |
| **Strict CSP & Zero-`eval` Dist Guard** | Non-root Nginx with `report-only` / `enforce` CSP and full security headers ([CSP Guide](https://mugsun.com/en/pc/csp)); `scripts/ci/check-dist-no-eval.sh` bans `eval`/`new Function`/`Function(` in entry & `vue-i18n` chunks (with library content fingerprinting for third-party allowlists) plus containerized CSP E2E |
| **Unit, Property & Mutation Testing** | Vitest unit & `fast-check` property-based tests + **StrykerJS** incremental mutation testing (`>= 90%` break threshold on HTTP error & locale utilities) |
| **4-Matrix Playwright UI Self-Check** | Backend-free `pnpm test:ui-check` verifies dialogs, empty-submit validation & layout health across **ZH / EN × Light / Dark** combinations ([UI Self-Check](https://mugsun.com/en/pc/ui-check)) |
| **Bundle Budgets & Supply-Chain Audits** | `scripts/ci/check-dist-budget.sh` enforces entry chunk `<= 260 KiB` gzip, initial preloaded JS `<= 380 KiB` gzip, zero `highlight.js` in initial chunks & zero uncompiled `:deep(` CSS leaks; CI also enforces AST semantic button checks, cross-stack icon/permission CDC, Trivy & Semgrep SAST |

## Common Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start Vite dev server on `:3006` and open browser |
| `pnpm build` | Run `vue-tsc --noEmit` and build production assets to `dist/` |
| `pnpm typecheck` / `pnpm lint` | Run TypeScript type check and ESLint architecture/style rules |
| `pnpm test` | Run all Vitest unit & property-based tests |
| `pnpm test:mutation` | Run StrykerJS mutation testing on core HTTP utilities |
| `pnpm test:ui-check` | Run backend-free 4-matrix Playwright UI self-check |
| `pnpm test:smoke` / `pnpm test:e2e` | Run zero-mock golden smoke / full Playwright end-to-end suites |
| `pnpm check:dist-eval` / `pnpm check:dist-budget` | Verify zero-`eval` chunks and entry `<= 260 KiB` gzip budget |
| `pnpm gen:api` | Regenerate `src/types/api/openapi.d.ts` from a running `mugsun-boot` instance |

> For local development, connect to `mugsun-boot` or `mugsun-cloud`. This repository has no standalone mock backend.

## Mugsun Ecosystem

| Repository | Version | Role |
| --- | --- | --- |
| [mugsun-boot](https://github.com/mugsun/mugsun-boot) | `v2.0.0` | Modular Spring Boot 4 + JDK 25 backend (RBAC, multi-tenancy, workflow, analytics, GIS, AI, 6 SQL dialects) |
| **[mugsun-pc](https://github.com/mugsun/mugsun-pc)** | **`v2.0.0`** | **Vue 3.5 + Vite 7 + Element Plus admin console with dynamic permissions and light/dark themes** |
| [mugsun-core](https://github.com/mugsun/mugsun-core) | `v2.0.0` | Maven Central foundation (JDK 25 BOM + zero-Spring core tool + 17 Spring Boot 4 starters) |
| [mugsun-track](https://github.com/mugsun/mugsun-track) | `v1.0.0` | Self-hosted browser analytics SDK (`@mugsun/track-web`: events, Web Vitals, errors & replay) |
| [mugsun-uniappx-ui](https://github.com/mugsun/mugsun-uniappx-ui) | `v1.1.4` | Native uni-app x Vapor UI library for 5 platforms (151 components + 9 scene templates) |
| [mugsun-docs](https://github.com/mugsun/mugsun-docs) | `v2.0.0` | Bilingual documentation site [mugsun.com](https://mugsun.com/en/) & `llms.txt` source |
| [mugsun-skills](https://github.com/mugsun/mugsun-skills) | `v2.0.0` | 19 Agent Skills + unified MCP & hooks for AI coding workflows (planning, design, SQL migrations, Vapor UI, TDD, patrol & review) |

> ⭐ **100% MIT open source — no paywalls, no encrypted bundles.** If Mugsun saves your team engineering time, give the repository a **Star** or open an [Issue](https://github.com/mugsun/mugsun-pc/issues) with feedback and feature requests.

## Credits, Contributing & License

- The UI foundation is derived from [art-design-pro](https://github.com/Daymychen/art-design-pro) (MIT). Full third-party attributions, icon sets, and font notices are documented in [NOTICE](./NOTICE).
- Please read the [Contributing Guide](https://github.com/mugsun/.github/blob/main/CONTRIBUTING_EN.md) before opening a PR. Report security vulnerabilities privately via [SECURITY.md](https://github.com/mugsun/.github/blob/main/SECURITY.md).
- Released under the [MIT License](./LICENSE).
