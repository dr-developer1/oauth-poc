import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService, PROVIDER } from './auth.service.js';
import { discoverProvider } from './oidc.provider.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, { provide: PROVIDER, useFactory: discoverProvider }],
})
export class AuthModule {}
