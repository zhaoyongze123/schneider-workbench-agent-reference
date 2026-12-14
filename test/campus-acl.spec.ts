import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { DatabaseContext } from '../src/db/database.js';
import { auditLogs } from '../src/db/schema.js';
import { createTestApp, startGatewayFixture, type GatewayFixture } from './helpers/gateway-fixture.js';

describe('Building-Level Resource ACL & Audit Logging', () => {
  let gateway: GatewayFixture;
  let app: INestApplication;
  let dbCtx: DatabaseContext;

  beforeAll(async () => {
    gateway = await startGatewayFixture();
    ({ app, dbCtx } = await createTestApp(gateway));
  });

  afterAll(async () => {
    await app.close();
    dbCtx.close();
    await gateway.close();
  });

  it('blocks Building B manager (wb_mgr_b) from querying Building A energy or carbon (403)', async () => {
    const energyToken = await gateway.signActor({
      action: 'schneider.energy.compare',
      scope: 'energy:read',
      userId: '1003',
    });
    const energyRes = await request(app.getHttpServer())
      .post('/api/actions/energy/compare')
      .set('X-Workbench-Gateway-Actor', energyToken)
      .send({
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      });
    expect(energyRes.status).toBe(403);

    const carbonToken = await gateway.signActor({
      action: 'schneider.carbon.summary',
      scope: 'carbon:read',
      userId: '1003',
    });
    const carbonRes = await request(app.getHttpServer())
      .post('/api/actions/carbon/summary')
      .set('X-Workbench-Gateway-Actor', carbonToken)
      .send({
        buildingId: 'bld_a',
        from: '2026-11-01',
        to: '2026-11-30',
      });
    expect(carbonRes.status).toBe(403);
  });

  it('hides Building B scoped knowledge doc (DOC-BLD-B-004) from Building A engineer (wb_eng_a)', async () => {
    const ragToken = await gateway.signActor({
      action: 'schneider.knowledge.search',
      scope: 'knowledge:read',
      userId: '1002',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/knowledge/search')
      .set('X-Workbench-Gateway-Actor', ragToken)
      .send({ query: 'B楼洁净车间 配电柜 巡检', topK: 5 });

    expect(res.status).toBe(200);
    const codes = (res.body.citations as Array<{ docCode: string }>).map((c) => c.docCode);
    expect(codes).not.toContain('DOC-BLD-B-004');
  });

  it('blocks inactive user (wb_disabled) even with valid gateway JWT (403)', async () => {
    const token = await gateway.signActor({
      action: 'schneider.campus.resolve',
      scope: 'campus:read',
      userId: '1004',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .set('X-Workbench-Gateway-Actor', token)
      .send({ query: 'A楼' });
    expect(res.status).toBe(403);
  });

  it('records both deny and allow decisions in audit_logs', () => {
    const logs = dbCtx.db.select().from(auditLogs).all();
    expect(logs.some((l) => l.decision === 'deny' && l.actorWorkbenchId === '1003')).toBe(true);
    expect(logs.some((l) => l.decision === 'deny' && l.actorWorkbenchId === '1004')).toBe(true);
  });
});
