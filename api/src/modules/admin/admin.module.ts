import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DocumentsModule } from '../documents/documents.module';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthService } from './admin-auth.service';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { SystemController } from './system.controller';
import { SystemHealthService } from './system-health.service';

@Module({
  imports: [JwtModule.register({}), DocumentsModule],
  controllers: [AdminAuthController, AdminController, SystemController],
  providers: [AdminAuthService, AdminService, SystemHealthService],
  exports: [AdminAuthService, AdminService],
})
export class AdminModule {}
