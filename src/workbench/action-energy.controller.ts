import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { ExposeApi, WorkbenchActor } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy } from '../authz/campus-access.policy.js';
import { assertActionReadBudget } from '../common/action-response-budget.js';
import { EnergyAnalyticsService } from '../domain/energy/energy-analytics.service.js';
import { compareEnergySchema, detectAnomaliesSchema } from './action-schemas.js';

@Controller('api/actions/energy')
export class EnergyActionsController {
  constructor(
    private readonly policy: CampusAccessPolicy,
    private readonly energy: EnergyAnalyticsService,
  ) {}

  @Post('compare')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.energy.compare',
    scope: 'energy:read',
    identities: ['user_delegated'],
  })
  compare(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.energy.compare');
    const input = compareEnergySchema.parse(body);
    return assertActionReadBudget(this.energy.compareEnergy(user, input));
  }

  @Post('anomalies')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.energy.anomalies',
    scope: 'energy:read',
    identities: ['user_delegated'],
  })
  anomalies(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.energy.anomalies');
    const input = detectAnomaliesSchema.parse(body);
    return assertActionReadBudget(this.energy.detectAnomalies(user, input));
  }
}
