# 产品需求重建：施耐德智慧园区能碳 Agent（Workbench 参考工程）

> **证据边界声明**：本文档是基于施耐德园区能碳/暖通业务场景与最新版 `@basilos-ai/workbench-sdk`（`0.1.0-beta.9`）技术契约进行的正向产品设计重建。本仓库中的功能、测试与评估结果均属于**新建参考工程**的验证成果，不追溯为原客户项目的历史生产实绩。

## 1. 目标用户与角色权限

| 角色 | 典型用户 | 核心诉求 | 数据权限边界 |
| --- | --- | --- | --- |
| 园区总管理员 (`campus_admin`) | 园区运营/能碳负责人 | 全局能耗总览、跨楼宇对比、碳盘查报告 | 园区全量建筑（A/B/C楼） |
| 能源工程师 (`energy_engineer`) | 暖通/节能专工 | 分项用能拆解、异常日检测、冷机 COP 归因 | 仅授权建筑（如 A/C楼） |
| 楼宇管理员 (`building_manager`) | 车间/楼宇主管 | 本楼宇用能趋势、设备告警上下文、安全规程检索 | 仅管辖建筑（如 B楼） |

## 2. 核心产品模块与本参考工程覆盖范围

| 产品模块 | 成熟产品规划能力 | 本参考工程实现状态 | 对应 Action / 模块 |
| --- | --- | --- | --- |
| 园区资源解析 | 建筑/区域/计量点模糊消歧 | 已实现（含 ACL 过滤与别名消歧） | `schneider.campus.resolve` |
| 设备与气象上下文 | 设备故障/维保/加班记录 + 气象度日 | 已实现（关联时间窗事实查询） | `schneider.campus.context.events` |
| 能源管理 | 电/水/气查询、环比/同比、分项拆解 | 已实现（100% 确定性计算） | `schneider.energy.compare` |
| 数据分析与归因 | Z-score 异常检测 + 事实/推测分离 | 已实现（自动关联设备与气象） | `schneider.energy.anomalies` |
| 碳排放管理 | Scope 1 + Scope 2 核算与因子溯源 | 已实现（含华东电网/天然气因子） | `schneider.carbon.summary` |
| 企业知识助手 | 制度/冷机手册/安全规程受控检索 | 已实现（SQLite FTS5 + 建筑 ACL + 拒答） | `schneider.knowledge.search` |
| 智能报告 | 结构化 JSON + Markdown 能碳分析报告 | 已实现（编排对比/异常/碳排服务） | `schneider.report.generate` |
| 权限与审计 | 网关 JWT 验签、建筑级 ACL、审计日志 | 已实现（`audit_logs` 全量落库） | `CampusAccessPolicy` |
| 前端工作台 | React 业务看板与运维后台 | 未纳入（聚焦核心后端与 Agent 集成） | — |
