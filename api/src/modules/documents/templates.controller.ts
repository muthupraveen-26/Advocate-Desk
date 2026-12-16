import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from './admin.guard';
import { RequireAdminPermissions } from '../auth/decorators/require-admin-permissions.decorator';
import { TemplatesService } from './templates.service';

const DOCX_LIMIT = 50 * 1024 * 1024;

function attachment(res: Response, buffer: Buffer, mime: string, name: string) {
  const raw = (name || 'document.docx').replace(/["\r\n\\]/g, '').trim() || 'document.docx';
  // See sendFile() in documents.controller.ts: non-ASCII names must stay out
  // of the quoted-string (ERR_INVALID_CHAR); filename* carries the real one.
  const fallback = raw.replace(/[^\x20-\x7E]/g, '_');
  res.set({
    'Content-Type': mime,
    'Content-Disposition': `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(raw)}`,
    'Content-Length': String(buffer.length),
  });
  res.send(buffer);
}

/** Advocate-facing template library (global + the advocate's private templates). */
@UseGuards(JwtAuthGuard)
@Controller('document-templates')
export class TemplatesController {
  constructor(private templates: TemplatesService) {}

  @Get('categories')
  categories(@Req() req: any) {
    return this.templates.categories(req.user.id);
  }

  @Get()
  list(@Req() req: any, @Query() query: any) {
    return this.templates.list(req.user.id, query);
  }

  @Get(':id')
  get(@Req() req: any, @Param('id') id: string) {
    return this.templates.getSerialized(req.user.id, id);
  }

  @Get(':id/download')
  async download(@Req() req: any, @Param('id') id: string, @Res() res: Response) {
    const { buffer, name, mime } = await this.templates.download(req.user.id, id);
    attachment(res, buffer, mime, name);
  }

  @Get(':id/preview')
  preview(@Req() req: any, @Param('id') id: string) {
    return this.templates.preview(req.user.id, id);
  }

  @Get(':id/placeholders')
  placeholders(@Req() req: any, @Param('id') id: string, @Query() query: any) {
    return this.templates.placeholders(req.user.id, id, query);
  }

  @Post('private')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: DOCX_LIMIT } }),
  )
  createPrivate(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.templates.createPrivate(req.user.id, req.user.userId, file, body);
  }

  @Post('from-document/:documentId')
  createFromDocument(
    @Req() req: any,
    @Param('documentId') documentId: string,
    @Body() body: any,
  ) {
    return this.templates.createFromDocument(
      req.user.id,
      req.user.userId,
      documentId,
      body,
    );
  }

  @Post(':id/report')
  report(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.templates.reportTemplate(req.user.id, id, body);
  }

  @Post(':id/list')
  listTemplate(@Req() req: any, @Param('id') id: string) {
    return this.templates.setListed(req.user.id, req.user.userId, id, true);
  }

  @Post(':id/unlist')
  unlistTemplate(@Req() req: any, @Param('id') id: string) {
    return this.templates.setListed(req.user.id, req.user.userId, id, false);
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.templates.update(req.user.id, req.user.userId, id, body, false);
  }

  @Post(':id/replace')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: DOCX_LIMIT } }),
  )
  replace(
    @Req() req: any,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.templates.replace(
      req.user.id,
      req.user.userId,
      id,
      file,
      body?.notes,
      false,
    );
  }

  @Get(':id/versions')
  versions(@Req() req: any, @Param('id') id: string) {
    return this.templates.versions(req.user.id, id, false);
  }

  @Post(':id/versions/:versionId/restore')
  restore(
    @Req() req: any,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.templates.restoreVersion(
      req.user.id,
      req.user.userId,
      id,
      versionId,
      false,
    );
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.templates.remove(req.user.id, id, false);
  }
}

/** Administrator-only global template and category management. */
@UseGuards(JwtAuthGuard, AdminGuard)
@RequireAdminPermissions('templates.view')
@Controller('admin/document-templates')
export class AdminTemplatesController {
  constructor(private templates: TemplatesService) {}

  @Get()
  list(@Query() query: any) {
    return this.templates.adminList(query);
  }

  @Get('pending-count')
  pendingCount() {
    return this.templates.adminPendingCount();
  }

  @Get('stats')
  stats() {
    return this.templates.adminStats();
  }

  @Get('downloads')
  downloads() {
    return this.templates.adminDownloads();
  }

  @Get('reports')
  reports(@Query() query: any) {
    return this.templates.adminReports(query?.status || 'OPEN');
  }

  @Patch('reports/:id')
  @RequireAdminPermissions('templates.moderate')
  resolveReport(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.templates.adminResolveReport(req.user.userId, id, body);
  }

  @Get('categories')
  categories() {
    return this.templates.adminCategories();
  }

  @Post('categories')
  @RequireAdminPermissions('templates.manage')
  createCategory(@Body() body: any) {
    return this.templates.createCategory(body);
  }

  @Put('categories/:id')
  @RequireAdminPermissions('templates.manage')
  updateCategory(@Param('id') id: string, @Body() body: any) {
    return this.templates.updateCategory(id, body);
  }

  @Delete('categories/:id')
  @RequireAdminPermissions('templates.manage')
  removeCategory(@Param('id') id: string) {
    return this.templates.removeCategory(id);
  }

  @Post()
  @RequireAdminPermissions('templates.manage')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: DOCX_LIMIT } }),
  )
  createGlobal(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.templates.createGlobal(req.user.userId, file, body);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.templates.getSerialized(null, id, true);
  }

  @Get(':id/preview')
  preview(@Param('id') id: string) {
    return this.templates.preview(null, id, true);
  }

  @Post(':id/moderate')
  @RequireAdminPermissions('templates.moderate')
  moderate(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.templates.adminModerate(req.user.userId, id, body);
  }

  @Get(':id/download')
  async download(@Param('id') id: string, @Res() res: Response) {
    const { buffer, name, mime } = await this.templates.download(null, id, true);
    attachment(res, buffer, mime, name);
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.templates.update(null, req.user.userId, id, body, true);
  }

  @Post(':id/replace')
  @RequireAdminPermissions('templates.manage')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: DOCX_LIMIT } }),
  )
  replace(
    @Req() req: any,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.templates.replace(
      null,
      req.user.userId,
      id,
      file,
      body?.notes,
      true,
    );
  }

  @Get(':id/versions')
  versions(@Param('id') id: string) {
    return this.templates.versions(null, id, true);
  }

  @Post(':id/versions/:versionId/restore')
  @RequireAdminPermissions('templates.manage')
  restore(
    @Req() req: any,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.templates.restoreVersion(
      null,
      req.user.userId,
      id,
      versionId,
      true,
    );
  }

  @Delete(':id')
  @RequireAdminPermissions('templates.manage')
  remove(@Param('id') id: string) {
    return this.templates.remove(null, id, true);
  }
}
