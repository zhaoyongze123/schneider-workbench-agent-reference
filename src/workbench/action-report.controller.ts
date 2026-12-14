import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { ExposeApi, WorkbenchActor } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy } from '../authz/campus-access.policy.js';
import { assertActionReadBudget } from '../common/action-response-budget.js';
import { ReportService } from '../domain/report/report.service.js';
import { reportGenerateSchema } from './action-schemas.js';

@Controller('api/actions/report')
export class ReportActionsController {
  constructor(
    private readonly policy: CampusAccessPolicy,
    private readonly report: ReportService,
  ) {}

  @Post('generate')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.report.generate',
    scope: 'report:read',
    identities: ['user_delegated'],
  })
  generate(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.report.generate');
    const input = reportGenerateSchema.parse(body);
    return assertActionReadBudget(this.report.generateEnergyCarbonReport(user, input));
  }
}
