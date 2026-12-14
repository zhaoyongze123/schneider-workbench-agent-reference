import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { ExposeApi, WorkbenchActor } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy } from '../authz/campus-access.policy.js';
import { assertActionReadBudget } from '../common/action-response-budget.js';
import { CarbonService } from '../domain/carbon/carbon.service.js';
import { carbonSummarySchema } from './action-schemas.js';

@Controller('api/actions/carbon')
export class CarbonActionsController {
  constructor(
    private readonly policy: CampusAccessPolicy,
    private readonly carbon: CarbonService,
  ) {}

  @Post('summary')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.carbon.summary',
    scope: 'carbon:read',
    identities: ['user_delegated'],
  })
  summary(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.carbon.summary');
    const input = carbonSummarySchema.parse(body);
    return assertActionReadBudget(this.carbon.summarizeCarbon(user, input));
  }
}
