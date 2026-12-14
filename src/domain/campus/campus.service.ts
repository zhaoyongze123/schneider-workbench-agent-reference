import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { CampusAccessPolicy, DB_CONTEXT, type ResolvedCampusUser } from '../../authz/campus-access.policy.js';
import type { DatabaseContext } from '../../db/database.js';
import { buildings, campuses, equipmentEvents, meters, weatherDaily } from '../../db/schema.js';

@Injectable()
export class CampusService {
  constructor(
    @Inject(DB_CONTEXT) private readonly dbCtx: DatabaseContext,
    private readonly policy: CampusAccessPolicy,
  ) {}

  resolveBuilding(user: ResolvedCampusUser, query: string) {
    const startedAt = Date.now();
    const normalized = query.trim().toLowerCase();
    const allBuildings = this.dbCtx.db.select().from(buildings).all();

    const matches = allBuildings.filter((b) => {
      const aliases: string[] = JSON.parse(b.aliasesJson);
      return (
        b.id.toLowerCase() === normalized ||
        b.code.toLowerCase() === normalized ||
        b.name.toLowerCase().includes(normalized) ||
        aliases.some((a) => a.toLowerCase().includes(normalized) || normalized.includes(a.toLowerCase()))
      );
    });

    const authorizedMatches = matches.filter((b) => user.accessibleBuildingIds.includes(b.id));
    const unauthorizedMatchExists = matches.length > 0 && authorizedMatches.length === 0;

    if (unauthorizedMatchExists) {
      this.policy.recordAudit({
        actorWorkbenchId: user.workbenchUserId,
        actorUserId: user.id,
        actionId: 'schneider.campus.resolve',
        resourceType: 'building_search',
        resourceId: query,
        decision: 'deny',
        reason: 'matched_buildings_outside_acl',
        latencyMs: Date.now() - startedAt,
      });
      return {
        query,
        matched: false,
        accessRestricted: true,
        candidates: [],
        message: '匹配到的建筑不在当前用户的授权访问范围内',
      };
    }

    const enriched = authorizedMatches.map((b) => {
      const campus = this.dbCtx.db
        .select()
        .from(campuses)
        .where(eq(campuses.id, b.campusId))
        .get();
      const buildingMeters = this.dbCtx.db
        .select({
          id: meters.id,
          code: meters.code,
          name: meters.name,
          energyType: meters.energyType,
          subSystem: meters.subSystem,
          unit: meters.unit,
        })
        .from(meters)
        .where(eq(meters.buildingId, b.id))
        .all();

      return {
        buildingId: b.id,
        code: b.code,
        name: b.name,
        aliases: JSON.parse(b.aliasesJson) as string[],
        floorAreaSqm: b.floorAreaSqm,
        usageType: b.usageType,
        campus: campus
          ? { id: campus.id, name: campus.name, gridRegion: campus.gridRegion }
          : null,
        meters: buildingMeters,
      };
    });

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.campus.resolve',
      resourceType: 'building_search',
      resourceId: enriched.map((e) => e.buildingId).join(',') || query,
      decision: 'allow',
      reason: `resolved_${enriched.length}_buildings`,
      latencyMs: Date.now() - startedAt,
    });

    return {
      query,
      matched: enriched.length > 0,
      accessRestricted: false,
      ambiguous: enriched.length > 1,
      candidates: enriched,
    };
  }

  getBuildingOrThrow(buildingId: string) {
    const b = this.dbCtx.db.select().from(buildings).where(eq(buildings.id, buildingId)).get();
    if (!b) throw new NotFoundException(`未找到建筑 ${buildingId}`);
    return b;
  }

  listContextEvents(user: ResolvedCampusUser, buildingId: string, from: string, to: string) {
    const startedAt = Date.now();
    this.policy.assertBuildingAccess(user, buildingId, 'schneider.campus.context.events', startedAt);
    const building = this.getBuildingOrThrow(buildingId);

    const events = this.dbCtx.db
      .select()
      .from(equipmentEvents)
      .where(
        and(
          eq(equipmentEvents.buildingId, buildingId),
          gte(equipmentEvents.startedAt, `${from}T00:00:00`),
          lte(equipmentEvents.startedAt, `${to}T23:59:59`),
        ),
      )
      .all();

    const weather = this.dbCtx.db
      .select()
      .from(weatherDaily)
      .where(
        and(
          eq(weatherDaily.campusId, building.campusId),
          gte(weatherDaily.date, from),
          lte(weatherDaily.date, to),
        ),
      )
      .all();

    const avgTempC =
      weather.length > 0
        ? Number((weather.reduce((acc, w) => acc + w.avgTempC, 0) / weather.length).toFixed(2))
        : null;
    const maxTempC =
      weather.length > 0 ? Math.max(...weather.map((w) => w.maxTempC)) : null;
    const totalCoolingDegreeDays = Number(
      weather.reduce((acc, w) => acc + w.coolingDegreeDays, 0).toFixed(2),
    );

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.campus.context.events',
      resourceType: 'building',
      resourceId: buildingId,
      decision: 'allow',
      reason: 'ok',
      latencyMs: Date.now() - startedAt,
    });

    return {
      buildingId,
      buildingName: building.name,
      period: { from, to },
      equipmentEvents: events,
      weatherSummary: {
        daysWithRecords: weather.length,
        avgTempC,
        maxTempC,
        totalCoolingDegreeDays,
      },
    };
  }
}
