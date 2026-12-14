# Campus Knowledge QA Skill

用于检索园区能源制度、设备运维手册与碳核算口径文档。

## 规则约束
1. 调用 `schneider.knowledge.search` 检索受建筑 ACL 过滤的文档片段。
2. 当返回 `evidenceStatus === "insufficient_evidence"` 时，必须明确告知知识库未命中相关依据，严禁基于常识编造制度或操作规程。
3. 所有引用必须标注 `docCode` 与 `sectionTitle`。
