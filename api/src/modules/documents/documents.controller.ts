import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
import { DocumentsService } from './documents.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

const UPLOAD_LIMIT = 50 * 1024 * 1024;

function sendFile(res: Response, buffer: Buffer, mime: string, name: string, inline = false) {
  const raw = (name || 'document').replace(/["\r\n\\]/g, '').trim() || 'document';
  // Non-ASCII names (Tamil/Hindi, curly quotes, ₹...) are invalid inside the
  // quoted-string and crash Node's header validation → ERR_INVALID_CHAR, so
  // the fallback name is forced to printable ASCII; the real name rides in
  // the RFC 5987 filename* parameter (percent-encoded UTF-8).
  const fallback = raw.replace(/[^\x20-\x7E]/g, '_');
  res.set({
    'Content-Type': mime,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(raw)}`,
    'Content-Length': String(buffer.length),
  });
  res.send(buffer);
}

@UseGuards(JwtAuthGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private documentsService: DocumentsService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: UPLOAD_LIMIT } }),
  )
  upload(@Req() req: any, @UploadedFile() file: Express.Multer.File, @Body() body: any) {
    return this.documentsService.uploadDocument(req.user.id, file, body);
  }

  @Post()
  createFromContent(@Req() req: any, @Body() body: any) {
    return this.documentsService.createFromContent(req.user.id, body);
  }

  @Post('generate')
  generate(@Req() req: any, @Body() body: any) {
    return this.documentsService.generateFromTemplate(req.user.id, req.user.userId, body);
  }

  // Legacy template routes kept so older screens keep working.
  @Post('templates')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: UPLOAD_LIMIT } }),
  )
  uploadTemplate(@Req() req: any, @UploadedFile() file: Express.Multer.File, @Body() body: any) {
    return this.documentsService.uploadDocument(req.user.id, file, {
      ...body,
      isTemplate: 'true',
    });
  }

  @Get('templates')
  getTemplates(@Req() req: any) {
    return this.documentsService.getTemplates(req.user.id);
  }

  @Get('templates/:id/download')
  async downloadTemplate(@Req() req: any, @Param('id') id: string, @Res() res: Response) {
    const { buffer, name, mime } = await this.documentsService.getTemplateDownloadBuffer(
      req.user.id,
      id,
    );
    sendFile(res, buffer, mime, name);
  }

  @Get('settings/me')
  getSettings(@Req() req: any) {
    return this.documentsService.getSettings(req.user.id);
  }

  @Put('settings/me')
  saveSettings(@Req() req: any, @Body() body: any) {
    return this.documentsService.saveSettings(req.user.id, body);
  }

  @Get()
  findAll(@Req() req: any, @Query() query: any) {
    return this.documentsService.findAll(req.user.id, query);
  }

  @Get(':id')
  findOne(@Req() req: any, @Param('id') id: string) {
    return this.documentsService.findOne(req.user.id, id);
  }

  @Get(':id/file')
  async file(@Req() req: any, @Param('id') id: string, @Res() res: Response) {
    const { buffer, name, mime } = await this.documentsService.getFileBuffer(req.user.id, id);
    res.set({ 'Cache-Control': 'no-store' });
    sendFile(res, buffer, mime, name, true);
  }

  @Get(':id/preview')
  preview(@Req() req: any, @Param('id') id: string) {
    return this.documentsService.preview(req.user.id, id);
  }

  @Get(':id/download')
  async download(
    @Req() req: any,
    @Param('id') id: string,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    const { buffer, name, mime } = await this.documentsService.download(
      req.user.id,
      req.user.userId,
      id,
      format === 'pdf' ? 'pdf' : 'docx',
      { ip: req.ip, userAgent: req.headers?.['user-agent'] },
    );
    sendFile(res, buffer, mime, name);
  }

  @Get(':id/pdf')
  async pdf(@Req() req: any, @Param('id') id: string, @Res() res: Response) {
    const { buffer, name, mime } = await this.documentsService.download(
      req.user.id,
      req.user.userId,
      id,
      'pdf',
      { ip: req.ip, userAgent: req.headers?.['user-agent'] },
    );
    sendFile(res, buffer, mime, name);
  }

  @Patch(':id/docx')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: UPLOAD_LIMIT } }),
  )
  saveDocx(
    @Req() req: any,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.documentsService.saveDocx(req.user.id, req.user.userId, id, file, body);
  }

  @Post(':id/revise')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: UPLOAD_LIMIT } }),
  )
  reviseDocx(
    @Req() req: any,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    return this.documentsService.reviseDocx(
      req.user.id,
      req.user.userId,
      id,
      file,
      body,
      { ip: req.ip, userAgent: req.headers?.['user-agent'] },
    );
  }

  @Get(':id/versions')
  versions(@Req() req: any, @Param('id') id: string) {
    return this.documentsService.versions(req.user.id, id);
  }

  @Get(':id/versions/:versionId/download')
  async versionDownload(
    @Req() req: any,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Res() res: Response,
  ) {
    const { buffer, name, mime } = await this.documentsService.versionDownload(
      req.user.id,
      id,
      versionId,
    );
    sendFile(res, buffer, mime, name);
  }

  @Post(':id/versions/:versionId/restore')
  restoreVersion(
    @Req() req: any,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    return this.documentsService.restoreVersion(
      req.user.id,
      req.user.userId,
      id,
      versionId,
    );
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() dto: any) {
    return this.documentsService.update(req.user.id, id, dto);
  }

  @Patch(':id/content')
  saveContent(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.documentsService.saveEditorContent(req.user.id, id, body.content);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.documentsService.remove(req.user.id, id);
  }
}
