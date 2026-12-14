# Campus Energy Analysis Skill

用于处理园区建筑用电、用水、用气查询、环比/同比对比及能耗升高归因分析。

## 标准执行链路
1. 先调用 `schneider.campus.resolve` 解析用户提到的建筑名称，禁止猜测 `buildingId`。
2. 调用 `schneider.energy.compare` 获取本期与基准期的确定性总量、日均、环比变化率及分项拆解，禁止模型心算百分比。
3. 当存在显著增长或用户询问原因时，调用 `schneider.energy.anomalies` 获取 Z-score 异常日、`observedFacts` 与 `candidateHypotheses`。
4. 如需排查具体设备机理（如冷机 COP 衰减），调用 `schneider.knowledge.search` 检索对应运维手册。
5. 输出时必须严格区分**已观测事实**（计量读数、故障工单、气象度日）与**待核实推测**。
