# ADR-0003: 资源级建筑 ACL 与委托身份审计

- **状态**：已采纳
- **背景**：仅依赖接口级 Scope（如 `energy:read`）无法阻止 B 楼管理员越权读取 A 楼能耗或未授权车间的配电规程。
- **决策**：所有 7 个业务 Action 强制声明 `identities: ['user_delegated']`，由 `CampusAccessPolicy` 将 Workbench 正整数 `userId` 映射至本地用户及 `user_building_grants`，在数据查询与 RAG 检索两层同时执行建筑级过滤，并将每次 `allow`/`deny` 写入 `audit_logs`。
