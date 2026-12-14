# Schneider Smart Campus Workbench Agent (Reference Rebuild)

基于最新版 `@basilos-ai/workbench-sdk`（`0.1.0-beta.9`）与 `workbench-oa-approval` AI-native 工程规范，正向重建的**施耐德智慧园区能碳 Agent 核心工程参考实现**（完全弃用旧版 Dify 静态工作流方案）。

> **证据边界说明**：本仓库为独立新建的参考工程，使用合成园区数据与本地 RS256/JWKS 网关夹具完成验证；所有测试与评估结果均为本参考工程的新增工程实践成果，不追溯为原客户项目的历史生产实绩。

## 核心技术架构
- **后端与接入**：NestJS 11 (ESM) + TypeScript 5.9 + `@basilos-ai/workbench-sdk/nestjs`
- **数据与检索**：SQLite (`better-sqlite3` WAL) + Drizzle ORM + SQLite FTS5 (BM25 + 中文 bigram)
- **契约与校验**：Zod + `zod-to-json-schema` → OpenAPI 3.0.3 + `schemaVersion: 2` 插件清单 (`manifest.yaml`)
- **安全与护栏**：`wb-gateway-actor+jwt` 网关验签、正整数委托身份映射、建筑级 ACL、`audit_logs` 审计、64 KiB 响应上下文预算

## 7 个核心 Workbench Actions

| Action ID | 方法与路径 | Scope | 核心职责 |
| --- | --- | --- | --- |
| `schneider.campus.resolve` | `POST /api/actions/campus/resolve` | `campus:read` | 建筑别名消歧与授权计量点查询 |
| `schneider.campus.context.events` | `POST /api/actions/campus/events` | `campus:read` | 设备故障/运维/加班事件与气象度日查询 |
| `schneider.energy.compare` | `POST /api/actions/energy/compare` | `energy:read` | 确定性环比对比、分项拆解与面积强度 |
| `schneider.energy.anomalies` | `POST /api/actions/energy/anomalies` | `energy:read` | Z-score 异常日检测与事实/假设分离归因 |
| `schneider.carbon.summary` | `POST /api/actions/carbon/summary` | `carbon:read` | Scope 1 + Scope 2 碳排放核算与因子溯源 |
| `schneider.knowledge.search` | `POST /api/actions/knowledge/search` | `knowledge:read` | 受建筑 ACL 约束的 FTS5 检索与防幻觉拒答 |
| `schneider.report.generate` | `POST /api/actions/report/generate` | `report:read` | 生成结构化 JSON + Markdown 能碳报告 |

## 快速验证

```sh
npm install
npm run typecheck
npm run build
npm test
npm run verify:manifest
npm run export:contract
npm run eval
```

## 目录结构
- [docs/product.md](docs/product.md) — 正向产品需求重建
- [docs/architecture.md](docs/architecture.md) — 技术架构与分层边界
- [docs/business-scenarios/](docs/business-scenarios/building-energy-anomaly.md) — 典型业务场景链路
- [docs/adr/](docs/adr/0001-workbench-runtime-over-dify.md) — 架构决策记录
- [src/](src/app.module.ts) — NestJS 模块、领域服务、ACL 与控制器
- [plugin/Schneider_Campus_app_v1.0.0/](plugin/Schneider_Campus_app_v1.0.0/manifest.yaml) — Workbench 插件清单与 3 个 Skill
- [test/](test/energy-scenario.spec.ts) — JWKS 网关鉴权、ACL、8 步归因与契约测试
- [evaluations/](evaluations/dataset.json) — 固定合成评估集与自动评测报告
- [knowledge-base/schneider-campus-agent-kb.md](knowledge-base/schneider-campus-agent-kb.md) — 提炼后的个人项目知识库
