import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { DatabaseContext } from '../src/db/database.js';
import { createTestApp, startGatewayFixture, type GatewayFixture } from './helpers/gateway-fixture.js';

describe('Carbon Accounting & Grounded Knowledge RAG', () => {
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

  it('computes deterministic Scope 1 + Scope 2 carbon emissions with factor provenance', async () => {
    const token = await gateway.signActor({
      action: 'schneider.carbon.summary',
      scope: 'carbon:read',
      userId: '1002',
    });
    const res = await request(app.getHttpServer())
      .post('/api/actions/carbon/summary')
      .set('X-Workbench-Gateway-Actor', token)
      .send({
        buildingId: 'bld_a',
        from: '2026-11-01',
        to: '2026-11-30',
      });

    expect(res.status).toBe(200);
    const { electricityKwh, naturalGasM3 } = res.body.activityData;
    const expectedScope1 = Number((naturalGasM3 * 2.1622).toFixed(3));
    const expectedScope2 = Number((electricityKwh * 0.5703).toFixed(3));
    expect(res.body.emissions.scope1KgCo2e).toBe(expectedScope1);
    expect(res.body.emissions.scope2KgCo2e).toBe(expectedScope2);
    expect(res.body.factorProvenance.length).toBe(2);
  });

  it('retrieves grounded HVAC chiller manual (DOC-HVAC-001) and refuses ungrounded queries', async () => {
    const token = await gateway.signActor({
      action: 'schneider.knowledge.search',
      scope: 'knowledge:read',
      userId: '1002',
    });

    const groundedRes = await request(app.getHttpServer())
      .post('/api/actions/knowledge/search')
      .set('X-Workbench-Gateway-Actor', token)
      .send({ query: '冷水机组 COP 衰减 冷凝器结垢', topK: 3 });

    expect(groundedRes.status).toBe(200);
    expect(groundedRes.body.evidenceStatus).toBe('grounded');
    expect(groundedRes.body.citations[0].docCode).toBe('DOC-HVAC-001');

    const ungroundedRes = await request(app.getHttpServer())
      .post('/api/actions/knowledge/search')
      .set('X-Workbench-Gateway-Actor', token)
      .send({ query: '量子反应堆冷却液配比标准', topK: 3 });

    expect(ungroundedRes.status).toBe(200);
    expect(ungroundedRes.body.evidenceStatus).toBe('insufficient_evidence');
    expect(ungroundedRes.body.totalHits).toBe(0);
  });
});
