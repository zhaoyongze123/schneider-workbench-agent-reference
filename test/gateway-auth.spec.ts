import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { DatabaseContext } from '../src/db/database.js';
import { createTestApp, startGatewayFixture, type GatewayFixture } from './helpers/gateway-fixture.js';

describe('Workbench Gateway JWT & Scope Enforcement', () => {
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

  it('rejects requests without X-Workbench-Gateway-Actor header (401)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .send({ query: 'A楼' });
    expect(res.status).toBe(401);
  });

  it('rejects raw Authorization Bearer tokens without gateway assertion (401)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .set('Authorization', 'Bearer spoofed-token')
      .send({ query: 'A楼' });
    expect(res.status).toBe(401);
  });

  it('rejects expired gateway actor JWT (401)', async () => {
    const expiredToken = await gateway.signActor({
      action: 'schneider.campus.resolve',
      scope: 'campus:read',
      userId: '1002',
      expOffsetSeconds: -60,
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .set('X-Workbench-Gateway-Actor', expiredToken)
      .send({ query: 'A楼' });
    expect(res.status).toBe(401);
  });

  it('rejects wrong scope for action (403)', async () => {
    const wrongScopeToken = await gateway.signActor({
      action: 'schneider.energy.compare',
      scope: 'campus:read',
      userId: '1002',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/energy/compare')
      .set('X-Workbench-Gateway-Actor', wrongScopeToken)
      .send({
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      });
    expect(res.status).toBe(403);
  });

  it('rejects application identity mode on user_delegated action (403)', async () => {
    const appOnlyToken = await gateway.signActor({
      action: 'schneider.campus.resolve',
      scope: 'campus:read',
      identityMode: 'application',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .set('X-Workbench-Gateway-Actor', appOnlyToken)
      .send({ query: 'A楼' });
    expect(res.status).toBe(403);
  });

  it('returns structured 400 on Zod validation failure', async () => {
    const token = await gateway.signActor({
      action: 'schneider.energy.compare',
      scope: 'energy:read',
      userId: '1002',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/energy/compare')
      .set('X-Workbench-Gateway-Actor', token)
      .send({
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: 'bad-date',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
