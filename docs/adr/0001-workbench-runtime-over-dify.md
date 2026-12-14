# ADR-0001: 采用 Workbench Runtime + SDK 替代 Dify 静态工作流

- **状态**：已采纳
- **背景**：早期 Dify 方案将意图路由、业务计算、多轮工具调用硬编码在可视化工作流画布中，导致版本治理困难、身份透传受限且难以做工程化测试与契约校验。
- **决策**：采用 `@basilos-ai/workbench-sdk`（`0.1.0-beta.9`）+ NestJS 11，将推理编排交给 Workbench Runtime，业务应用仅暴露带 Zod 校验与 OpenAPI 契约的 `@ExposeApi` Action。
- **权衡**：需要维护 `manifest.yaml` 与代码装饰器的一致性，但可通过 `npm run verify:manifest` 自动化门禁彻底消除漂移风险。
