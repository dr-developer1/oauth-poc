import { Module } from '@nestjs/common';
import { AuthController, PROVIDER } from './auth.controller.js';
import { discoverProvider } from './oidc.js';

@Module({
  controllers: [AuthController],
  providers: [{ provide: PROVIDER, useFactory: discoverProvider }],
})
export class AppModule {}
