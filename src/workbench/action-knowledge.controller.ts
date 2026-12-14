import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import type { Actor } from '@basilos-ai/workbench-sdk';
import { ExposeApi, WorkbenchActor } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy } from '../authz/campus-access.policy.js';
import { assertActionReadBudget } from '../common/action-response-budget.js';
import { KnowledgeRagService } from '../domain/knowledge/knowledge-rag.service.js';
import { knowledgeSearchSchema } from './action-schemas.js';

@Controller('api/actions/knowledge')
export class KnowledgeActionsController {
  constructor(
    private readonly policy: CampusAccessPolicy,
    private readonly knowledge: KnowledgeRagService,
  ) {}

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  @ExposeApi({
    id: 'schneider.knowledge.search',
    scope: 'knowledge:read',
    identities: ['user_delegated'],
  })
  search(@WorkbenchActor() actor: Actor, @Body() body: unknown) {
    const user = this.policy.resolveDelegatedUser(actor, 'schneider.knowledge.search');
    const input = knowledgeSearchSchema.parse(body);
    return assertActionReadBudget(this.knowledge.searchKnowledge(user, input));
  }
}
