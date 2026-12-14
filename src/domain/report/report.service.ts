import { Inject, Injectable } from '@nestjs/common';
import { CampusAccessPolicy, type ResolvedCampusUser } from '../../authz/campus-access.policy.js';
import { CarbonService } from '../carbon/carbon.service.js';
import { EnergyAnalyticsService } from '../energy/energy-analytics.service.js';

@Injectable()
export class ReportService {
  constructor(
    @Inject(CampusAccessPolicy) private readonly policy: CampusAccessPolicy,
    private readonly energy: EnergyAnalyticsService,
    private readonly carbon: CarbonService,
  ) {}

  generateEnergyCarbonReport(
    user: ResolvedCampusUser,
    input: {
      buildingId: string;
      currentFrom: string;
      currentTo: string;
      baselineFrom: string;
      baselineTo: string;
    },
  ) {
    const startedAt = Date.now();
    this.policy.assertBuildingAccess(user, input.buildingId, 'schneider.report.generate', startedAt);

    const energyComparison = this.energy.compareEnergy(user, {
      buildingId: input.buildingId,
      energyType: 'electricity',
      currentFrom: input.currentFrom,
      currentTo: input.currentTo,
      baselineFrom: input.baselineFrom,
      baselineTo: input.baselineTo,
      includeDailySeries: false,
    });

    const anomalies = this.energy.detectAnomalies(user, {
      buildingId: input.buildingId,
      energyType: 'electricity',
      from: input.currentFrom,
      to: input.currentTo,
    });

    const carbonSummary = this.carbon.summarizeCarbon(user, {
      buildingId: input.buildingId,
      from: input.currentFrom,
      to: input.currentTo,
    });

    const markdown = [
      `# ${energyComparison.buildingName} 能碳分析报告 (${input.currentFrom} ~ ${input.currentTo})`,
      '',
      '## 1. 用电环比核心指标',
      `- 本期总用电：${energyComparison.currentPeriod.total} ${energyComparison.unit}（日均 ${energyComparison.currentPeriod.dailyAverage} ${energyComparison.unit}）`,
      `- 基准期用电：${energyComparison.baselinePeriod.total} ${energyComparison.unit}（日均 ${energyComparison.baselinePeriod.dailyAverage} ${energyComparison.unit}）`,
      `- 总量环比变化：${energyComparison.comparison.totalDelta >= 0 ? '+' : ''}${energyComparison.comparison.totalDelta} ${energyComparison.unit}（${energyComparison.comparison.totalChangePct}%）`,
      `- 单位面积电耗：${energyComparison.currentPeriod.intensityPerSqm} ${energyComparison.unit}/m²`,
      '',
      '## 2. 碳排放核算（Scope 1 + Scope 2）',
      `- 总排放量：${carbonSummary.emissions.totalTonnesCo2e} tCO2e（Scope 1: ${carbonSummary.emissions.scope1KgCo2e} kgCO2e，Scope 2: ${carbonSummary.emissions.scope2KgCo2e} kgCO2e）`,
      `- 碳排放强度：${carbonSummary.emissions.intensityKgCo2ePerSqm} kgCO2e/m²`,
      '',
      '## 3. 异常日与已观测事实',
      ...anomalies.observedFacts.map((f) => `- ${f}`),
    ].join('\n');

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.report.generate',
      resourceType: 'building_report',
      resourceId: input.buildingId,
      decision: 'allow',
      reason: 'ok',
      latencyMs: Date.now() - startedAt,
    });

    return {
      reportType: 'building_energy_carbon_executive',
      generatedAt: new Date().toISOString(),
      buildingId: energyComparison.buildingId,
      buildingName: energyComparison.buildingName,
      energyComparison,
      anomalies,
      carbonSummary,
      markdown,
    };
  }
}
