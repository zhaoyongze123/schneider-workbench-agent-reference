import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte } from 'drizzle-orm';
import { CampusAccessPolicy, DB_CONTEXT, type ResolvedCampusUser } from '../../authz/campus-access.policy.js';
import type { DatabaseContext } from '../../db/database.js';
import { campuses, carbonFactors, energyReadings } from '../../db/schema.js';
import { CampusService } from '../campus/campus.service.js';

function round3(n: number): number {
  return Number(n.toFixed(3));
}

@Injectable()
export class CarbonService {
  constructor(
    @Inject(DB_CONTEXT) private readonly dbCtx: DatabaseContext,
    private readonly policy: CampusAccessPolicy,
    private readonly campus: CampusService,
  ) {}

  summarizeCarbon(user: ResolvedCampusUser, input: { buildingId: string; from: string; to: string }) {
    const startedAt = Date.now();
    this.policy.assertBuildingAccess(user, input.buildingId, 'schneider.carbon.summary', startedAt);
    const building = this.campus.getBuildingOrThrow(input.buildingId);
    const campusRow = this.dbCtx.db
      .select()
      .from(campuses)
      .where(eq(campuses.id, building.campusId))
      .get();

    const region = campusRow?.gridRegion ?? 'east_china';
    const factors = this.dbCtx.db
      .select()
      .from(carbonFactors)
      .where(eq(carbonFactors.region, region))
      .all();

    const readings = this.dbCtx.db
      .select()
      .from(energyReadings)
      .where(
        and(
          eq(energyReadings.buildingId, input.buildingId),
          gte(energyReadings.readingDate, input.from),
          lte(energyReadings.readingDate, input.to),
        ),
      )
      .all();

    const totalsByType = new Map<string, number>();
    for (const r of readings) {
      totalsByType.set(r.energyType, (totalsByType.get(r.energyType) ?? 0) + r.value);
    }

    const elecKwh = totalsByType.get('electricity') ?? 0;
    const gasM3 = totalsByType.get('gas') ?? 0;
    const waterM3 = totalsByType.get('water') ?? 0;

    const elecFactor = factors.find((f) => f.energyType === 'electricity');
    const gasFactor = factors.find((f) => f.energyType === 'gas');

    const scope1Kg = gasFactor ? round3(gasM3 * gasFactor.factorKgCo2ePerUnit) : 0;
    const scope2Kg = elecFactor ? round3(elecKwh * elecFactor.factorKgCo2ePerUnit) : 0;
    const totalKg = round3(scope1Kg + scope2Kg);
    const totalTonnes = round3(totalKg / 1000);

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.carbon.summary',
      resourceType: 'building_carbon',
      resourceId: input.buildingId,
      decision: 'allow',
      reason: 'ok',
      latencyMs: Date.now() - startedAt,
    });

    return {
      buildingId: building.id,
      buildingName: building.name,
      floorAreaSqm: building.floorAreaSqm,
      gridRegion: region,
      period: { from: input.from, to: input.to },
      activityData: {
        electricityKwh: round3(elecKwh),
        naturalGasM3: round3(gasM3),
        waterM3: round3(waterM3),
      },
      emissions: {
        scope1KgCo2e: scope1Kg,
        scope2KgCo2e: scope2Kg,
        totalKgCo2e: totalKg,
        totalTonnesCo2e: totalTonnes,
        intensityKgCo2ePerSqm: round3(totalKg / building.floorAreaSqm),
      },
      factorProvenance: [elecFactor, gasFactor].filter(Boolean).map((f) => ({
        energyType: f!.energyType,
        scope: f!.scope,
        factorKgCo2ePerUnit: f!.factorKgCo2ePerUnit,
        unit: f!.unit,
        sourceName: f!.sourceName,
        version: f!.version,
      })),
    };
  }
}
