import { Module } from '@nestjs/common';
import { FontsService } from './fonts.service';
import { AdminFontsController, FontsController } from './fonts.controller';

@Module({
  controllers: [FontsController, AdminFontsController],
  providers: [FontsService],
  exports: [FontsService],
})
export class FontsModule {}
