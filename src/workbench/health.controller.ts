import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'schneider-workbench-agent-reference',
      timestamp: new Date().toISOString(),
    };
  }
}
