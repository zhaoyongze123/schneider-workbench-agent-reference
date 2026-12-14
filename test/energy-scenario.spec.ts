import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { DatabaseContext } from '../src/db/database.js';
import { createTestApp, startGatewayFixture, type GatewayFixture } from './helpers/gateway-fixture.js';

describe('End-to-End Scenario: Building A Monthly Energy Comparison & Root-Cause Attribution', () => {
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

  it('executes the 8-step attribution chain for Building A (2026-11 vs 2026-10)', async () => {
    // Step 2: Resolve "A楼" -> bld_a
    const resolveToken = await gateway.signActor({
      action: 'schneider.campus.resolve',
      scope: 'campus:read',
      userId: '1002',
    });
    const resolveRes = await request(app.getHttpServer())
      .post('/api/actions/campus/resolve')
      .set('X-Workbench-Gateway-Actor', resolveToken)
      .send({ query: 'A楼' });

    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.matched).toBe(true);
    expect(resolveRes.body.candidates[0].buildingId).toBe('bld_a');

    // Step 4 & 5: Deterministic MoM comparison
    const compareToken = await gateway.signActor({
      action: 'schneider.energy.compare',
      scope: 'energy:read',
      userId: '1002',
    });
    const compareRes = await request(app.getHttpServer())
      .post('/api/actions/energy/compare')
      .set('X-Workbench-Gateway-Actor', compareToken)
      .send({
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      });

    expect(compareRes.status).toBe(200);
    expect(compareRes.body.comparison.totalDelta).toBeGreaterThan(10000);
    expect(compareRes.body.comparison.totalChangePct).toBeGreaterThan(10);
    expect(compareRes.body.comparison.subsystemBreakdown.hvac.delta).toBeGreaterThan(5000);

    // Step 6 & 7: Anomaly detection + fact vs hypothesis separation
    const anomalyToken = await gateway.signActor({
      action: 'schneider.energy.anomalies',
      scope: 'energy:read',
      userId: '1002',
    });
    const anomalyRes = await request(app.getHttpServer())
      .post('/api/actions/energy/anomalies')
      .set('X-Workbench-Gateway-Actor', anomalyToken)
      .send({
        buildingId: 'bld_a',
        energyType: 'electricity',
        from: '2026-11-01',
        to: '2026-11-30',
        zScoreThreshold: 1.5,
      });

    expect(anomalyRes.status).toBe(200);
    const anomalyDates = (anomalyRes.body.anomalousDays as Array<{ date: string }>).map(
      (d) => d.date,
    );
    expect(anomalyDates).toEqual([
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
      '2026-11-16',
    ]);

    const hypotheses = anomalyRes.body.candidateHypotheses as Array<{
      hypothesis: string;
      confidence: string;
      evidenceStatus: string;
    }>;
    const hvacHyp = hypotheses.find((h) => h.hypothesis.includes('冷水机组'));
    const weatherHyp = hypotheses.find((h) => h.hypothesis.includes('高温天气'));
    expect(hvacHyp?.confidence).toBe('high');
    expect(weatherHyp?.confidence).toBe('rejected');

    // Step 8: Generate structured executive report
    const reportToken = await gateway.signActor({
      action: 'schneider.report.generate',
      scope: 'report:read',
      userId: '1002',
    });
    const reportRes = await request(app.getHttpServer())
      .post('/api/actions/report/generate')
      .set('X-Workbench-Gateway-Actor', reportToken)
      .send({
        buildingId: 'bld_a',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      });

    expect(reportRes.status).toBe(200);
    expect(reportRes.body.markdown).toContain('A楼研发中心 能碳分析报告');
    expect(reportRes.body.markdown).toContain('CH-A-02');
  });
});
