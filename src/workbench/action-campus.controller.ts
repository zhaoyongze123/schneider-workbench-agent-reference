import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { ExposeApi, WorkbenchActor } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy } from '../authz/campus-access.policy.js';
import { assertActionReadBudget } from '../common/action-response-budget.js';
import { CampusService } from '../domain/campus/campus.service.js';
import { campusEventsSchema, resolveBuildingSchema } from './action-schemas.js';

@Controller('api/actions/campus')
export class CampusActionsController {
  constructor(
    private readonly policy: CampusAccessPolicy,
    private readonly campus: CampusService,
  ) {}

  @Post('resolve')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.campus.resolve',
    scope: 'campus:read',
    identities: ['user_delegated'],
  })
  resolve(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.campus.resolve');
    const input = resolveBuildingSchema.parse(body);
    return assertActionReadBudget(this.campus.resolveBuilding(user, input.query));
  }

  @Post('events')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.campus.context.events',
    scope: 'campus:read',
    identities: ['user_delegated'],
  })
  events(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.campus.context.events');
    const input = campusEventsSchema.parse(body);
    return assertActionReadBudget(
      this.campus.listContextEvents(user, input.buildingId, input.from, input.to),
    );
  }
}
