# 业务场景 01：A 楼月度用电环比分析与异常升高归因

## 典型提问
> “帮我分析一下本月园区 A 楼的用电情况，和上个月对比一下，看看能耗升高的原因。”

## 8 步标准执行链路

1. **意图理解（Workbench Runtime）**：加载 `campus-energy-analysis` Skill，识别目标建筑“A楼”、能源类型“电力”、对比周期（2026-11 vs 2026-10）。
2. **建筑标识解析（`schneider.campus.resolve`）**：将“A楼”消歧为授权建筑 `bld_a`（A楼研发中心，18,000 m²）。
3. **身份与权限校验（`CampusAccessPolicy`）**：验证 `actor.userId()` 对应的本地用户 `u_eng_a`（1002）拥有 `bld_a` 访问权，并写入 `audit_logs`。
4. **确定性周期对比（`schneider.energy.compare`）**：查询 `energy_readings` 聚合本月与基准月总量、日均、分项拆解（`hvac` / `lighting` / `plug`）。在合成数据中，2026-11 较 2026-10 总用电上升 `+23.83%`，其中暖通分项贡献主要增量。
5. **异常日检测（`schneider.energy.anomalies`）**：基于 Z-score（阈值 `1.5`）识别出 `2026-11-12` 至 `2026-11-16` 连续 5 个异常高能耗日。
6. **多源事实关联**：自动关联同期 `equipment_events` 与 `weather_daily`：
   - 设备故障：`CH-A-02`（A楼2号离心式冷水机组）冷凝器结垢，COP 从 `5.4` 降至 `3.6`（`2026-11-11` ~ `2026-11-17`）。
   - 运营加班：`LAB-A-3F` 研发测试实验室连续加班（`2026-11-13` ~ `2026-11-15`）。
   - 气象事实：累计制冷度日 `CDD = 0`，排除外部高温天气驱动。
7. **知识库检索（`schneider.knowledge.search`）**：检索 `DOC-HVAC-001`，获取冷凝器端差超标清洗处置规范。
8. **结构化报告输出（`schneider.report.generate`）**：生成区分“已观测事实”与“候选假设”的 Markdown + JSON 报告。
