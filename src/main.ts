import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { join } from 'node:path';
import multipart from '@fastify/multipart';
import {maxFile} from './portal/ticket-actions';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import session from '@fastify/session';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { PortalStore } from './portal/portal.store';
import { runtimeConfig, sessionLifetime } from './runtime-config';

async function bootstrap() {
  const config = runtimeConfig(process.env);
  const passenger = Boolean((globalThis as { PhusionPassenger?: unknown }).PhusionPassenger);
  const adapter = new FastifyAdapter({ trustProxy: config.production && !passenger ? [...config.proxies] : false });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    adapter,
  );
  const database = app.get(PortalStore);
  const sessions = config.production ? database.sessions() : undefined;
  if (config.production && sessions) {
    await database.readiness(true);
    const server = adapter.getInstance();
    server.addHook('onRequest', async (request, reply) => {
      if (passenger) {
        const proto = request.headers['!~passenger-proto'];
        const address = request.headers['!~passenger-client-address'];
        Object.defineProperty(request, 'protocol', { value: proto === 'https' ? 'https' : 'http' });
        if (typeof address === 'string' && isIP(address)) {
          Object.defineProperty(request, 'ip', { value: address });
        }
      }
      if (request.host.toLowerCase() !== config.url.host.toLowerCase()) {
        return reply.code(421).send({ status: 'host inválido' });
      }
      if (request.protocol !== 'https') {
        return reply.code(426).send({ status: 'se requiere HTTPS' });
      }
      reply.header('Strict-Transport-Security', 'max-age=31536000');
    });
    const cleanup = setInterval(() => {
      void sessions.prune().catch(() => server.log.warn('No se pudieron limpiar las sesiones vencidas.'));
    }, 30 * 60 * 1000).unref();
    server.addHook('onClose', async () => clearInterval(cleanup));
  }
  await app.register(multipart,{limits:{files:5,fileSize:maxFile,fields:20,fieldSize:50000}});
  await app.register(cookie);
  await app.register(session, {
    cookieName: config.production ? '__Host-plp2_session' : 'plp2_session',
    secret: config.production ? config.secret : randomBytes(48).toString('hex'),
    store: sessions,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.production, path: '/', maxAge: sessionLifetime },
  });
  await app.register(rateLimit, { global: false });
  app.useStaticAssets({ root: join(__dirname, '../public'), prefix: '/public/' });
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
}

void bootstrap().catch(() => {
  process.stderr.write('El CRM no pudo iniciar. Verifica el entorno, la base de datos y las migraciones.\n');
  process.exit(1);
});
