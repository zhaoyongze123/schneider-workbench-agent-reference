# Campus Carbon Accounting Skill

用于核算园区建筑范围一（Scope 1）与范围二（Scope 2）碳排放。

## 规则约束
1. 必须先通过 `schneider.campus.resolve` 确认授权建筑。
2. 调用 `schneider.carbon.summary` 获取确定性排放总量（kgCO2e / tCO2e）、单位面积碳强度及排放因子版本溯源。
3. 回答必须完整标注排放因子来源与生效年份，不得自行替换或估算电网排放因子。
