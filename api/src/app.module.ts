import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';

import { validateEnvironment } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './modules/storage/storage.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { EmailModule } from './modules/email/email.module';
import { RateLimitModule } from './modules/rate-limit/rate-limit.module';

import { AuthModule } from './modules/auth/auth.module';
import { OtpModule } from './modules/otp/otp.module';
import { CasesModule } from './modules/cases/cases.module';
import { ClientsModule } from './modules/clients/clients.module';
import { HearingsModule } from './modules/hearings/hearings.module';
import { CourtsModule } from './modules/courts/courts.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { FinanceModule } from './modules/finance/finance.module';
import { SearchModule } from './modules/search/search.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { LegalLibraryModule } from './modules/legal-library/legal-library.module';
import { StaffModule } from './modules/staff/staff.module';
import { UsersModule } from './modules/users/users.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { FontsModule } from './modules/fonts/fonts.module';
import { SpeechModule } from './modules/speech/speech.module';
import { AdminModule } from './modules/admin/admin.module';
import { RefundsModule } from './modules/refunds/refunds.module';

@Module({
  imports: [
    // Config (global) with fail-fast production validation.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),

    // Background jobs (stale payment reconciliation).
    ScheduleModule.forRoot(),

    // Shared infrastructure (SMTP and Redis are optional in development and
    // required by startup validation in production).
    EmailModule,
    RateLimitModule,

    // Only public assets (licensed web fonts) are served statically.
    // Private documents/templates are available exclusively through
    // authenticated API routes.
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads', 'public'),
      serveRoot: '/uploads',
    }),

    // Core modules
    PrismaModule,
    StorageModule,
    NotificationsModule,

    // Feature modules
    AuthModule,
    OtpModule,
    CasesModule,
    ClientsModule,
    HearingsModule,
    CourtsModule,
    TasksModule,
    RemindersModule,
    DocumentsModule,
    FinanceModule,
    SearchModule,
    DashboardModule,
    LegalLibraryModule,
    StaffModule,
    UsersModule,
    CalendarModule,
    FontsModule,
    SpeechModule,
    AdminModule,
    RefundsModule,
  ],
})
export class AppModule {}

