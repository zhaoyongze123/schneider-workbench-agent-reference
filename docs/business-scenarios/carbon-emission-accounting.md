# 业务场景 02：建筑 Scope 1 / Scope 2 碳排放核算

## 典型提问
> “计算 A 楼 2026 年 11 月的碳排放总量，并说明排放因子依据。”

## 执行与溯源机制
1. 通过 `schneider.campus.resolve` 解析 `bld_a`。
2. 调用 `schneider.carbon.summary`（Scope `carbon:read`）：
   - **Scope 1（直接排放）**：天然气消耗量（m³） × `2.1622 kgCO2e/m³`（GB/T 32151 参考因子）。
   - **Scope 2（间接排放）**：外购电力（kWh） × `0.5703 kgCO2e/kWh`（华东区域电网基准因子）。
   - **水耗口径**：单独输出 `waterM3` 活动数据，不计入温室气体范围一/二排放。
3. 在合成数据验证（`eval-carbon-01`）中，2026-11 A楼总排放为 `94.628 tCO2e`，并附带 2 条完整的因子版本与来源溯源记录。
