# 更新日志

本文件记录 [mugsun-pc](https://github.com/mugsun/mugsun-pc) 的重要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [Unreleased]

### 优化

- 设计令牌：修正根字号 16px 消除 rem 缩水，统一 4px 控件与同心圆角阶梯
- 暗色主题：替换暖灰为冷蓝灰表面阶梯，校准主按钮对比度与深色主题色阶
- 布局壳层：对齐 48px 顶栏与侧栏、修复消息角标裁切及设置抽屉毛玻璃效果
- 表格表单：修复搜索栏双倍按钮间距、统一工具栏 32px 图标钮与分页对比度
- 核心页面：优化登录页排版、工作台图表卡片以及用户管理双栏响应式弹窗

## [1.0.0] - 2026-12-26

### 新增

- 系统管理：用户、角色、菜单、部门、岗位、字典、参数、区划、节假日与序号
- 租户运营：多租户、租户套餐、租户数据源管理与跨租户客户端状态隔离
- 工作流与低代码：流程设计器（支持 AI 节点）、审批中心、表单设计与代码生成
- 开放平台与消息：OAuth2 客户端、API 密钥、对象存储、短信与多渠道通知模板
- 可选 GIS 模块：OpenLayers 二维、Cesium 三维、空间分析、图层管理与热力叠加
- 可选 Track 埋点模块：概览、漏斗、留存、访问路径、性能、错误堆栈还原与回放
- 可选 AI 智能中心：模型配置、知识库文档解析、编排画布、配额账单与对话助手
- 主题与国际化：亮暗双模式、WCAG 2.1 AA 主题色、中英双语与自定义 SVG 空态
- 安全与加固：五类行为验证码、国密 SM2/SM4-GCM 传输、严格 CSP 与 DOMPurify
- 工程与门禁：Vitest 单测与属性测试、StrykerJS 变异测试、Playwright 冒烟与 CI

[unreleased]: https://github.com/mugsun/mugsun-pc/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/mugsun/mugsun-pc/releases/tag/v1.0.0
