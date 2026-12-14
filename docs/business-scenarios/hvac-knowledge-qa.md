# 业务场景 03：受控企业知识库问答与防幻觉拒答

## 设计原则
1. **文档级建筑 ACL**：知识文档支持 `buildingId` 作用域绑定。例如 `DOC-BLD-B-004`（B楼洁净车间配电安全操作规程）仅对拥有 `bld_b` 权限的用户可见；A/C楼工程师 `1002` 检索时会被自动过滤。
2. **混合检索**：结合 SQLite FTS5 `bm25()` 排序与中文二元切分（bigram）覆盖率打分，并设置最低相关性阈值（`score >= 0.6`）。
3. **显式拒答契约**：未命中受控片段时返回 `evidenceStatus: "insufficient_evidence"` 与 `totalHits: 0`，配合 `campus-knowledge-qa` Skill 约束模型不得基于常识编造。
