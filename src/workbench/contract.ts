import { WorkbenchRegistry } from '@basilos-ai/workbench-sdk/nestjs';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ZodTypeAny } from 'zod';
import {
  campusEventsSchema,
  carbonSummarySchema,
  compareEnergySchema,
  detectAnomaliesSchema,
  knowledgeSearchSchema,
  reportGenerateSchema,
  resolveBuildingSchema,
} from './action-schemas.js';

interface ActionContractMeta {
  summary: string;
  requestSchema: ZodTypeAny;
}

const ACTION_CONTRACT_META: Record<string, ActionContractMeta> = {
  'schneider.campus.resolve': {
    summary: '按名称或别名解析授权建筑唯一标识与计量点列表',
    requestSchema: resolveBuildingSchema,
  },
  'schneider.campus.context.events': {
    summary: '查询授权建筑在指定时间窗内的设备故障/运维/加班事件及气象摘要',
    requestSchema: campusEventsSchema,
  },
  'schneider.energy.compare': {
    summary: '计算授权建筑本期与基准期用能总量、环比变化、分项拆解及面积强度',
    requestSchema: compareEnergySchema,
  },
  'schneider.energy.anomalies': {
    summary: '基于 Z-score 检测异常高能耗日并关联设备事件与气象事实',
    requestSchema: detectAnomaliesSchema,
  },
  'schneider.carbon.summary': {
    summary: '按区域电网与燃料因子计算授权建筑 Scope 1 + Scope 2 碳排放',
    requestSchema: carbonSummarySchema,
  },
  'schneider.knowledge.search': {
    summary: '检索受建筑 ACL 约束的能碳制度、冷机运维手册与排放标准片段',
    requestSchema: knowledgeSearchSchema,
  },
  'schneider.report.generate': {
    summary: '生成授权建筑的能碳对比、异常归因与碳排放结构化报告',
    requestSchema: reportGenerateSchema,
  },
};

export function buildSchneiderOpenApiContract(
  registry: WorkbenchRegistry,
  version = 'schneider.campus.v1',
) {
  const manifest = registry.getManifest();
  const paths: Record<string, Record<string, unknown>> = {};

  for (const api of manifest.apis) {
    const meta = ACTION_CONTRACT_META[api.id];
    if (!meta) {
      throw new Error(`Missing OpenAPI contract metadata for Action ${api.id}`);
    }
    const methodKey = api.method.toLowerCase();
    paths[api.path] ??= {};
    paths[api.path]![methodKey] = {
      operationId: api.id,
      summary: meta.summary,
      'x-workbench-scopes': api.scopes,
      'x-workbench-identities': api.identities,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: zodToJsonSchema(meta.requestSchema, {
              target: 'openApi3',
              $refStrategy: 'none',
            }),
          },
        },
      },
      responses: {
        '200': {
          description: '成功返回结构化业务结果',
          content: {
            'application/json': {
              schema: { type: 'object', additionalProperties: true },
            },
          },
        },
        '400': { description: '请求参数校验失败' },
        '401': { description: 'Workbench 网关 JWT 验签失败' },
        '403': { description: '缺少委托用户、Scope 或建筑 ACL 权限' },
        '404': { description: '目标建筑或资源不存在' },
        '413': { description: '响应超出上下文预算限制' },
      },
    };
  }

  return registry.openApi({
    openapi: '3.0.3',
    info: {
      title: 'Schneider Smart Campus Agent API (Reference Rebuild)',
      version,
    },
    paths,
  });
}
