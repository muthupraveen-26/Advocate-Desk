import { Module } from '@nestjs/common';
import { LegalLibraryService } from './legal-library.service';
import { LegalLibraryController } from './legal-library.controller';
import { LegalSearchService } from './legal-search.service';

@Module({
  controllers: [LegalLibraryController],
  providers: [LegalLibraryService, LegalSearchService],
  exports: [LegalLibraryService, LegalSearchService],
})
export class LegalLibraryModule {}
