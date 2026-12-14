import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte } from 'drizzle-orm';
import { CampusAccessPolicy, DB_CONTEXT, type ResolvedCampusUser } from '../../authz/campus-access.policy.js';
import type { DatabaseContext } from '../../db/database.js';
import { energyReadings, equipmentEvents, meters, weatherDaily } from '../../db/schema.js';
import { CampusService } from '../campus/campus.service.js';

export type EnergyType = 'electricity' | 'water' | 'gas';

function round2(n: number): number {
  return Number(n.toFixed(2));
}

@Injectable()
export class EnergyAnalyticsService {
  constructor(
    @Inject(DB_CONTEXT) private readonly dbCtx: DatabaseContext,
    private readonly policy: CampusAccessPolicy,
    private readonly campus: CampusService,
  ) {}

  private aggregatePeriod(buildingId: string, energyType: EnergyType, from: string, to: string) {
    const buildingMeters = this.dbCtx.db
      .select()
      .from(meters)
      .where(and(eq(meters.buildingId, buildingId), eq(meters.energyType, energyType)))
      .all();

    const meterById = new Map(buildingMeters.map((m) => [m.id, m]));
    const rows = this.dbCtx.db
      .select()
      .from(energyReadings)
      .where(
        and(
          eq(energyReadings.buildingId, buildingId),
          eq(energyReadings.energyType, energyType),
          gte(energyReadings.readingDate, from),
          lte(energyReadings.readingDate, to),
        ),
      )
      .all();

    const dailyMap = new Map<string, number>();
    const subsystemMap = new Map<string, number>();

    for (const r of rows) {
      dailyMap.set(r.readingDate, (dailyMap.get(r.readingDate) ?? 0) + r.value);
      const sub = meterById.get(r.meterId)?.subSystem ?? 'main';
      subsystemMap.set(sub, (subsystemMap.get(sub) ?? 0) + r.value);
    }

    const dailySeries = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value: round2(value) }));

    const total = round2(dailySeries.reduce((acc, d) => acc + d.value, 0));
    const days = dailySeries.length;
    const dailyAverage = days > 0 ? round2(total / days) : 0;
    const peakDay =
      dailySeries.length > 0
        ? dailySeries.reduce((best, cur) => (cur.value > best.value ? cur : best))
        : null;

    const unit = buildingMeters[0]?.unit ?? (energyType === 'electricity' ? 'kWh' : 'm3');

    return {
      unit,
      days,
      total,
      dailyAverage,
      peakDay,
      bySubsystem: Object.fromEntries(
        Array.from(subsystemMap.entries()).map(([k, v]) => [k, round2(v)]),
      ),
      dailySeries,
    };
  }

  compareEnergy(
    user: ResolvedCampusUser,
    input: {
      buildingId: string;
      energyType: EnergyType;
      currentFrom: string;
      currentTo: string;
      baselineFrom: string;
      baselineTo: string;
      includeDailySeries?: boolean;
    },
  ) {
    const startedAt = Date.now();
    this.policy.assertBuildingAccess(user, input.buildingId, 'schneider.energy.compare', startedAt);
    const building = this.campus.getBuildingOrThrow(input.buildingId);

    const current = this.aggregatePeriod(
      input.buildingId,
      input.energyType,
      input.currentFrom,
      input.currentTo,
    );
    const baseline = this.aggregatePeriod(
      input.buildingId,
      input.energyType,
      input.baselineFrom,
      input.baselineTo,
    );

    const totalDelta = round2(current.total - baseline.total);
    const totalChangePct =
      baseline.total > 0 ? round2(((current.total - baseline.total) / baseline.total) * 100) : null;
    const dailyAvgDelta = round2(current.dailyAverage - baseline.dailyAverage);
    const dailyAvgChangePct =
      baseline.dailyAverage > 0
        ? round2(((current.dailyAverage - baseline.dailyAverage) / baseline.dailyAverage) * 100)
        : null;

    const subsystemDelta: Record<string, { current: number; baseline: number; delta: number; changePct: number | null }> = {};
    const allSubs = new Set([
      ...Object.keys(current.bySubsystem),
      ...Object.keys(baseline.bySubsystem),
    ]);
    for (const sub of allSubs) {
      const cVal = current.bySubsystem[sub] ?? 0;
      const bVal = baseline.bySubsystem[sub] ?? 0;
      subsystemDelta[sub] = {
        current: cVal,
        baseline: bVal,
        delta: round2(cVal - bVal),
        changePct: bVal > 0 ? round2(((cVal - bVal) / bVal) * 100) : null,
      };
    }

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.energy.compare',
      resourceType: 'building_energy',
      resourceId: `${input.buildingId}:${input.energyType}`,
      decision: 'allow',
      reason: 'ok',
      latencyMs: Date.now() - startedAt,
    });

    return {
      buildingId: building.id,
      buildingName: building.name,
      floorAreaSqm: building.floorAreaSqm,
      energyType: input.energyType,
      unit: current.unit,
      currentPeriod: {
        from: input.currentFrom,
        to: input.currentTo,
        days: current.days,
        total: current.total,
        dailyAverage: current.dailyAverage,
        intensityPerSqm: round2(current.total / building.floorAreaSqm),
        peakDay: current.peakDay,
        ...(input.includeDailySeries ? { dailySeries: current.dailySeries } : {}),
      },
      baselinePeriod: {
        from: input.baselineFrom,
        to: input.baselineTo,
        days: baseline.days,
        total: baseline.total,
        dailyAverage: baseline.dailyAverage,
        intensityPerSqm: round2(baseline.total / building.floorAreaSqm),
        peakDay: baseline.peakDay,
      },
      comparison: {
        totalDelta,
        totalChangePct,
        dailyAvgDelta,
        dailyAvgChangePct,
        subsystemBreakdown: subsystemDelta,
      },
    };
  }

  detectAnomalies(
    user: ResolvedCampusUser,
    input: {
      buildingId: string;
      energyType: EnergyType;
      from: string;
      to: string;
      zScoreThreshold?: number;
    },
  ) {
    const startedAt = Date.now();
    this.policy.assertBuildingAccess(
      user,
      input.buildingId,
      'schneider.energy.anomalies',
      startedAt,
    );
    const building = this.campus.getBuildingOrThrow(input.buildingId);
    const threshold = input.zScoreThreshold ?? 1.8;
    const period = this.aggregatePeriod(input.buildingId, input.energyType, input.from, input.to);

    const values = period.dailySeries.map((d) => d.value);
    const mean = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
    const variance =
      values.length > 0
        ? values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length
        : 0;
    const stdDev = Math.sqrt(variance);

    const anomalousDays = period.dailySeries
      .map((d) => {
        const zScore = stdDev > 0 ? (d.value - mean) / stdDev : 0;
        return {
          date: d.date,
          value: d.value,
          unit: period.unit,
          zScore: round2(zScore),
          deviationPctFromMean: mean > 0 ? round2(((d.value - mean) / mean) * 100) : 0,
        };
      })
      .filter((d) => d.zScore >= threshold);

    const events = this.dbCtx.db
      .select()
      .from(equipmentEvents)
      .where(
        and(
          eq(equipmentEvents.buildingId, input.buildingId),
          gte(equipmentEvents.startedAt, `${input.from}T00:00:00`),
          lte(equipmentEvents.startedAt, `${input.to}T23:59:59`),
        ),
      )
      .all();

    const weather = this.dbCtx.db
      .select()
      .from(weatherDaily)
      .where(
        and(
          eq(weatherDaily.campusId, building.campusId),
          gte(weatherDaily.date, input.from),
          lte(weatherDaily.date, input.to),
        ),
      )
      .all();

    const totalCoolingDegreeDays = round2(
      weather.reduce((acc, w) => acc + w.coolingDegreeDays, 0),
    );

    const observedFacts: string[] = [];
    if (anomalousDays.length > 0) {
      observedFacts.push(
        `检测到 ${anomalousDays.length} 个异常高能耗日（Z-score >= ${threshold}）：${anomalousDays[0]!.date} 至 ${anomalousDays[anomalousDays.length - 1]!.date}，峰值 ${Math.max(...anomalousDays.map((d) => d.value))} ${period.unit}/日。`,
      );
    }
    for (const ev of events) {
      observedFacts.push(
        `设备/运营记录 [${ev.equipmentCode} ${ev.equipmentName}] (${ev.eventType}, ${ev.startedAt} ~ ${ev.endedAt ?? '持续中'}): ${ev.summary}`,
      );
    }
    observedFacts.push(
      `气象事实：统计期共 ${weather.length} 天，累计制冷度日 (CDD) = ${totalCoolingDegreeDays}，平均气温 ${weather.length > 0 ? round2(weather.reduce((a, w) => a + w.avgTempC, 0) / weather.length) : 'N/A'}°C。`,
    );

    const candidateHypotheses = [
      ...(events.some((e) => e.eventType === 'fault' && e.systemType === 'hvac')
        ? [
            {
              hypothesis: '冷水机组冷凝器结垢导致 COP 衰减，推高暖通分项电耗',
              evidenceStatus: 'supported_by_event_and_submeter',
              confidence: 'high',
            },
          ]
        : []),
      ...(events.some((e) => e.eventType === 'overtime')
        ? [
            {
              hypothesis: '研发实验室连续加班测试叠加夜间通风照明负荷',
              evidenceStatus: 'supported_by_overtime_log',
              confidence: 'medium',
            },
          ]
        : []),
      {
        hypothesis: '外部高温天气导致制冷负荷激增',
        evidenceStatus:
          totalCoolingDegreeDays === 0 ? 'ruled_out_by_weather_data' : 'possible_contributor',
        confidence: totalCoolingDegreeDays === 0 ? 'rejected' : 'medium',
      },
    ];

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.energy.anomalies',
      resourceType: 'building_anomalies',
      resourceId: `${input.buildingId}:${input.energyType}`,
      decision: 'allow',
      reason: `found_${anomalousDays.length}_anomalies`,
      latencyMs: Date.now() - startedAt,
    });

    return {
      buildingId: building.id,
      buildingName: building.name,
      energyType: input.energyType,
      period: { from: input.from, to: input.to },
      statistics: {
        daysAnalyzed: period.days,
        dailyMean: round2(mean),
        dailyStdDev: round2(stdDev),
        zScoreThreshold: threshold,
      },
      anomalousDays,
      observedFacts,
      candidateHypotheses,
    };
  }
}
