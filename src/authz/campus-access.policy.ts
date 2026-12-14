import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { DatabaseContext } from '../db/database.js';
import { auditLogs, buildings, userBuildingGrants, users } from '../db/schema.js';

export const DB_CONTEXT = Symbol('DB_CONTEXT');

export interface ResolvedCampusUser {
  id: string;
  workbenchUserId: string;
  displayName: string;
  role: 'campus_admin' | 'energy_engineer' | 'building_manager' | 'viewer';
  isActive: boolean;
  accessibleBuildingIds: string[];
}

@Injectable()
export class CampusAccessPolicy {
  constructor(@Inject(DB_CONTEXT) private readonly dbCtx: DatabaseContext) {}

  resolveDelegatedUser(actor: Actor, actionId: string): ResolvedCampusUser {
    const workbenchUserId = actor.userId();
    if (!workbenchUserId) {
      this.recordAudit({
        actorWorkbenchId: actor.subject || 'anonymous',
        actorUserId: null,
        actionId,
        resourceType: 'identity',
        resourceId: null,
        decision: 'deny',
        reason: 'missing_delegated_user_id',
        latencyMs: 0,
      });
      throw new ForbiddenException('需要用户委托身份 (user_delegated)');
    }

    const user = this.dbCtx.db
      .select()
      .from(users)
      .where(eq(users.workbenchUserId, workbenchUserId))
      .get();

    if (!user) {
      this.recordAudit({
        actorWorkbenchId: workbenchUserId,
        actorUserId: null,
        actionId,
        resourceType: 'identity',
        resourceId: null,
        decision: 'deny',
        reason: 'user_not_provisioned_in_campus',
        latencyMs: 0,
      });
      throw new ForbiddenException(`用户 ${workbenchUserId} 尚未在园区系统授权`);
    }

    if (!user.isActive) {
      this.recordAudit({
        actorWorkbenchId: workbenchUserId,
        actorUserId: user.id,
        actionId,
        resourceType: 'identity',
        resourceId: user.id,
        decision: 'deny',
        reason: 'user_inactive',
        latencyMs: 0,
      });
      throw new ForbiddenException('当前用户账号已停用');
    }

    let accessibleBuildingIds: string[];
    if (user.role === 'campus_admin') {
      accessibleBuildingIds = this.dbCtx.db
        .select({ id: buildings.id })
        .from(buildings)
        .all()
        .map((b) => b.id);
    } else {
      accessibleBuildingIds = this.dbCtx.db
        .select({ buildingId: userBuildingGrants.buildingId })
        .from(userBuildingGrants)
        .where(eq(userBuildingGrants.userId, user.id))
        .all()
        .map((g) => g.buildingId);
    }

    return {
      id: user.id,
      workbenchUserId: user.workbenchUserId,
      displayName: user.displayName,
      role: user.role,
      isActive: user.isActive,
      accessibleBuildingIds,
    };
  }

  assertBuildingAccess(
    user: ResolvedCampusUser,
    buildingId: string,
    actionId: string,
    startedAtMs: number,
  ): void {
    if (user.accessibleBuildingIds.includes(buildingId)) {
      return;
    }
    this.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId,
      resourceType: 'building',
      resourceId: buildingId,
      decision: 'deny',
      reason: 'building_acl_denied',
      latencyMs: Date.now() - startedAtMs,
    });
    throw new ForbiddenException(`无权访问建筑 ${buildingId} 的能碳或设备数据`);
  }

  recordAudit(entry: {
    actorWorkbenchId: string;
    actorUserId: string | null;
    actionId: string;
    resourceType: string;
    resourceId: string | null;
    decision: 'allow' | 'deny';
    reason: string;
    latencyMs: number;
  }): void {
    this.dbCtx.db
      .insert(auditLogs)
      .values({
        id: `aud_${randomUUID()}`,
        actorWorkbenchId: entry.actorWorkbenchId,
        actorUserId: entry.actorUserId,
        actionId: entry.actionId,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        decision: entry.decision,
        reason: entry.reason,
        latencyMs: Math.max(0, entry.latencyMs),
        createdAt: new Date().toISOString(),
      })
      .run();
  }
}
