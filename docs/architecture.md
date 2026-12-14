# 技术架构重建：AI-Native 园区能碳参考架构

## 1. 整体分层架构

本工程彻底摒弃早期基于 Dify 工作流编排的静态节点方案，采用与 `workbench-oa-approval` 一致的 **Workbench Runtime + SDK 契约层 + 确定性领域服务** 分层架构：

```mermaid
flowchart TB
  User["园区用户（自然语言交互）"] --> Runtime["Basilos Workbench Runtime<br/>意图理解 · Session · Skill 路由 · 工具编排"]
  Runtime -->|"X-Workbench-Gateway-Actor (wb-gateway-actor+jwt, 30s TTL)"| SDK["Workbench SDK 接入层 (@basilos-ai/workbench-sdk/nestjs)<br/>OIDC/JWKS 验签 · Scope 校验 · user_delegated 身份提取"]
  SDK --> AuthZ["CampusAccessPolicy<br/>Workbench ID 映射 · 建筑级 ACL · audit_logs 审计"]
  AuthZ --> Domain["确定性领域服务层 (NestJS 11 + TypeScript)"]
  Domain --> CampusSvc["CampusService<br/>建筑消歧 · 设备事件 · 气象"]
  Domain --> EnergySvc["EnergyAnalyticsService<br/>环比对比 · 分项拆解 · Z-score 异常"]
  Domain --> CarbonSvc["CarbonService<br/>Scope 1/2 核算 · 因子溯源"]
  Domain --> RagSvc["KnowledgeRagService<br/>FTS5 BM25 + 建筑 ACL + 拒答"]
  Domain --> ReportSvc["ReportService<br/>Markdown + JSON 报告编排"]
  Domain --> DB["SQLite (better-sqlite3 WAL + Drizzle ORM + FTS5)"]
```

## 2. 关键架构边界

1. **Runtime 与业务应用解耦**：Workbench 负责 LLM 推理、多步工具调用与用户会话；业务应用通过 `@ExposeApi` 暴露 7 个无状态 HTTP Action，并导出 `OpenAPI 3.0.3` 契约与 `schemaVersion: 2` 插件清单 (`manifest.yaml`)。
2. **网关零信任身份传递**：应用源站仅信任 Workbench 网关签发的 `X-Workbench-Gateway-Actor`（`RS256`、`typ: wb-gateway-actor+jwt`、`exp - iat <= 30s`）。原始 `Authorization: Bearer` 或缺失网关头直接返回 `401`。
3. **LLM 推理与确定性计算分离**：所有电量求和、环比百分比（如 `+23.83%`）、Z-score 异常阈值、Scope 1/2 碳排乘积（如 `94.628 tCO2e`）均在 TypeScript 服务层完成，严禁模型心算。
4. **上下文预算保护**：`assertActionReadBudget` 限制单次 Action 序列化响应不超过 64 KiB，防止长序列读数撑爆 Agent 上下文窗口。
