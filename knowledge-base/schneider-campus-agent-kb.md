# 个人项目知识库：施耐德智慧园区能碳 Agent（Workbench 重建参考工程）

> **事实边界与溯源声明**：本知识库提炼自新建参考工程 `schneider-workbench-agent-reference`（基于 `@basilos-ai/workbench-sdk@0.1.0-beta.9` 与 `workbench-oa-approval` 工程实践重建）。文中列出的测试通过率与评估指标均来自本参考工程在合成数据集上的真实执行结果，**不追溯为原客户项目的历史生产实绩**。

## 1. 完整业务背景与产品设计
- **业务痛点**：大型制造与研发园区（以施耐德上海临港园区为参考模型）同时存在暖通空调（HVAC）、实验室/产线用电、天然气与水耗等多维计量数据，以及设备故障台账、气象度日与运维手册。传统看板只能“看数字”，无法回答“为什么这个月 A 楼用电飙升”等跨源归因问题。
- **产品定位**：以 Basilos Workbench 作为统一自然语言入口与 Agent Runtime，围绕**建筑资源解析、能耗环比与分项拆解、Z-score 异常归因、Scope 1/2 碳排核算、受控知识库问答、结构化报告**构建 7 个原子业务 Action 与 3 个专用 Skill。

## 2. 系统架构及模块职责
- **网关接入层（`src/workbench/`）**：通过 `WorkbenchModule.forRoot({ contractOnly: true, scopeNames })` 自动扫描 `@ExposeApi` 路由，验证网关签发的 `X-Workbench-Gateway-Actor`（`wb-gateway-actor+jwt`，RS256，30s 有效期），拒绝裸 Bearer Token。
- **权限与审计层（`src/authz/campus-access.policy.ts`）**：强制 `user_delegated` 委托身份；校验 Workbench 正整数 ID（`^[1-9]\d*$`）映射的本地账号激活状态，执行建筑级 ACL（`user_building_grants`），并将所有 `allow`/`deny` 写入 `audit_logs`。
- **确定性领域层（`src/domain/`）**：
  - `CampusService`：建筑别名消歧（如“A楼” → `bld_a`）与设备/气象上下文查询。
  - `EnergyAnalyticsService`：本期/基准期总量、日均、环比变化率、面积强度（`kWh/m²`）、分项拆解与 Z-score 异常检测。
  - `CarbonService`：Scope 1（天然气 `2.1622 kgCO2e/m³`）+ Scope 2（华东电网 `0.5703 kgCO2e/kWh`）确定性核算与因子溯源。
  - `KnowledgeRagService`：SQLite FTS5 BM25 + 中文 bigram 混合检索，强制建筑级文档过滤与 `insufficient_evidence` 拒答。
  - `ReportService`：编排对比、异常与碳排结果，生成可审计 Markdown + JSON 报告。
- **数据层（`src/db/`）**：`better-sqlite3`（WAL 模式 + 外键约束 + FTS5 虚表）+ Drizzle ORM。

## 3. 核心代码实现与调用链
以典型场景 *“分析本月 A 楼用电情况并与上月对比，查找升高原因”* 为例：
1. `POST /api/actions/campus/resolve` → `CampusActionsController.resolve` → `CampusAccessPolicy.resolveDelegatedUser` → `CampusService.resolveBuilding("A楼")` → 返回 `bld_a`。
2. `POST /api/actions/energy/compare` → `EnergyAnalyticsService.compareEnergy` → 聚合 `energy_readings` 得出 2026-11 较 2026-10 用电上升 `+23.83%`（暖通分项贡献主要增量）。
3. `POST /api/actions/energy/anomalies` → `EnergyAnalyticsService.detectAnomalies` → 识别 `2026-11-12`~`2026-11-16` 连续 5 个异常日，自动关联 `CH-A-02` 冷水机组冷凝器结垢故障（高置信度）与 `LAB-A-3F` 加班记录，并以 `CDD = 0` 排除高温天气驱动（`rejected`）。
4. `POST /api/actions/knowledge/search` → `KnowledgeRagService.searchKnowledge` → 命中 `DOC-HVAC-001` 冷机结垢排查手册。
5. `POST /api/actions/report/generate` → `ReportService.generateEnergyCarbonReport` → 输出完整报告。

## 4. 技术原理与方案对比
| 维度 | 旧版 Dify 静态工作流（已弃用） | 新版 Workbench Runtime + SDK（本工程） |
| --- | --- | --- |
| 编排方式 | 画布硬编码条件分支 | Runtime 自主工具编排 + Skill 约束 |
| 身份与权限 | 易丢失终端用户上下文 | `wb-gateway-actor+jwt` 30s 短期断言 + 建筑级 ACL |
| 数值计算 | 易混入 LLM 节点导致心算误差 | 100% 下沉 TypeScript 确定性服务 |
| 契约治理 | 手工维护接口文档 | Zod → OpenAPI 3.0.3 + `manifest.yaml` 自动门禁 |

## 5. 工程决策及其权衡
- **ADR-0001（去 Dify 化）**：放弃可视化静态流程，换取更高的类型安全、测试覆盖率与契约一致性；代价是需要维护 `manifest.yaml` 与代码装饰器同步（通过 `verify-plugin-manifest.mjs` 自动化解决）。
- **ADR-0002（确定性计算边界）**：所有指标计算留在后端，LLM 只做解释与归因综合，杜绝数值幻觉。
- **ADR-0003（资源级 ACL + 64 KiB 预算）**：仅靠接口 Scope 不足以防越权，必须在服务层校验 `buildingId` 并限制响应字节数，防止长时序数据撑爆上下文。

## 6. 测试与实际验证结果（本参考工程实测）
- **静态检查与构建**：`npm run typecheck` 与 `npm run build` 均 0 错误通过。
- **契约与清单门禁**：`npm run verify:manifest` 验证 7 个 Action 100% 一致；`npm run export:contract` 导出 7 条 OpenAPI 3.0.3 路径。
- **集成测试（`npm test`）**：基于真实 `jose` RS256 OIDC/JWKS 本地网关夹具运行 5 个测试文件、14 个用例全部通过（涵盖过期/伪造 JWT 拒绝、Scope 越权拒绝、B楼经理访问 A楼 403、跨楼宇 RAG 隔离、停用账号拦截、8 步归因链路、Scope 1/2 碳排与拒答）。
- **合成评估（`npm run eval`）**：数据集 `schneider-campus-eval.v1`（SHA-256 `91f20df30db270062d7cd609deb9c75d0b07084458a2a379b5f0d519d1d955e3`）6/6 用例 100% 通过：
  - `eval-energy-01`：环比 `+23.83%`，检出 5 个异常日；
  - `eval-carbon-01`：核算总排放 `94.628 tCO2e`（2 条因子溯源）；
  - `eval-rag-01`：命中 `DOC-HVAC-001`（得分 `4.519`）；
  - `eval-rag-02`：返回 `insufficient_evidence`（0 命中）。

## 7. 架构局限性与扩展方案
- **当前局限**：使用单机 SQLite 存储时序读数与 FTS5 文本检索，未接入真实 BMS/EMS MQTT 实时流，也未包含前端看板 UI。
- **扩展路径**：时序表 `energy_readings` 可平滑迁移至 TimescaleDB / PostgreSQL 分区表；RAG 检索层可在 `KnowledgeRagService` 内无缝叠加向量召回（RRF 融合）；前端可直接复用 `workbench-oa-approval` 的 React 19 + `@rjsf/shadcn` 体系。

## 8. 与通用计算机基础知识的关联
- **密码学与零信任身份**：非对称签名（RS256）、JWKS 公钥轮转发现（`.well-known/openid-configuration`）、短期 JWT（30s TTL）与防重放 `jti`。
- **数据库与检索**：关系型复合索引（`building_id, energy_type, reading_date`）、SQLite WAL 并发控制、倒排索引与 BM25 相关性排序（FTS5）。
- **软件工程**：依赖倒置、策略模式（`CampusAccessPolicy`）、契约驱动开发（Zod → OpenAPI）与确定性业务预言机（Business Oracle）评估。
