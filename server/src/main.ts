import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { installWeb } from './web';
import { readFileSync } from 'node:fs';

async function bootstrap() {
  const pfxPath = process.env.HAPPY_CASINO_TLS_PFX;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, pfxPath ? {
    httpsOptions: {
      pfx: readFileSync(pfxPath),
      passphrase: process.env.HAPPY_CASINO_TLS_PASSPHRASE,
    },
  } : {});
  app.set('query parser', 'extended');
  app.enableCors();
  if (process.env.HAPPY_CASINO_WEB_ROOT) {
    if (!pfxPath) throw new Error('El acceso web requiere HTTPS');
    installWeb(app, process.env.HAPPY_CASINO_WEB_ROOT);
  }
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  await app.listen(process.env.PORT || 3000);
  console.log(`API corriendo en ${pfxPath ? 'https' : 'http'}://localhost:${process.env.PORT || 3000}/api`);
  return app;
}
// The normal checked launcher awaits/owns shutdown; compiled container startup
// keeps executing the same real bootstrap without a second initialization.
export const application = bootstrap();
