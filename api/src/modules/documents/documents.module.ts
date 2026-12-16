import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';
import { DocxEngineService } from './docx-engine.service';
import { TemplatesService } from './templates.service';
import {
  AdminTemplatesController,
  TemplatesController,
} from './templates.controller';
import { DocumentPaymentsService } from './document-payments.service';
import {
  AdminDocumentPaymentsController,
  DocumentPaymentsController,
} from './document-payments.controller';

@Module({
  imports: [MulterModule.register({ storage: memoryStorage() })],
  controllers: [
    DocumentsController,
    TemplatesController,
    AdminTemplatesController,
    DocumentPaymentsController,
    AdminDocumentPaymentsController,
  ],
  providers: [
    DocumentsService,
    DocxEngineService,
    TemplatesService,
    DocumentPaymentsService,
  ],
  exports: [DocumentsService, DocxEngineService, TemplatesService, DocumentPaymentsService],
})
export class DocumentsModule {}
