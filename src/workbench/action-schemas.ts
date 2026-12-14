import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期必须为 YYYY-MM-DD 格式');
const buildingId = z.string().trim().min(1, 'buildingId 不能为空');
const energyType = z.enum(['electricity', 'water', 'gas']);

export const resolveBuildingSchema = z
  .object({
    query: z.string().trim().min(1, '建筑查询关键词不能为空').max(80),
  })
  .strict();

export const campusEventsSchema = z
  .object({
    buildingId,
    from: isoDate,
    to: isoDate,
  })
  .strict();

export const compareEnergySchema = z
  .object({
    buildingId,
    energyType: energyType.default('electricity'),
    currentFrom: isoDate,
    currentTo: isoDate,
    baselineFrom: isoDate,
    baselineTo: isoDate,
    includeDailySeries: z.boolean().optional().default(false),
  })
  .strict();

export const detectAnomaliesSchema = z
  .object({
    buildingId,
    energyType: energyType.default('electricity'),
    from: isoDate,
    to: isoDate,
    zScoreThreshold: z.number().min(0.5).max(5).optional().default(1.8),
  })
  .strict();

export const carbonSummarySchema = z
  .object({
    buildingId,
    from: isoDate,
    to: isoDate,
  })
  .strict();

export const knowledgeSearchSchema = z
  .object({
    query: z.string().trim().min(1, '检索词不能为空').max(200),
    category: z.enum(['ems_policy', 'hvac_manual', 'meter_spec', 'carbon_standard']).optional(),
    buildingId: z.string().trim().min(1).optional(),
    topK: z.number().int().min(1).max(10).optional().default(3),
  })
  .strict();

export const reportGenerateSchema = z
  .object({
    buildingId,
    currentFrom: isoDate,
    currentTo: isoDate,
    baselineFrom: isoDate,
    baselineTo: isoDate,
  })
  .strict();
