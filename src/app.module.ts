import { Controller, Get, Module, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { PortalModule } from './portal/portal.module';
import { PortalStore } from './portal/portal.store';
import { crmEnv } from './runtime-config';

@Controller('health')
class HealthController {
  constructor(private readonly database: PortalStore) {}

  @Get()
  health() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store');
    try {
      await this.database.readiness(process.env.NODE_ENV === 'production');
      const revision = crmEnv('RELEASE') ?? '';
      return { status: 'ok', release: /^[0-9a-f]{40}$/.test(revision) ? revision : 'local' };
    } catch {
      reply.code(503);
      return { status: 'unavailable' };
    }
  }
}

@Module({ imports: [LoyaltyModule, PortalModule], controllers: [HealthController] })
export class AppModule {}
