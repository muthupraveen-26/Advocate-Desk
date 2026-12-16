import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Injectable()
export class SpeechService {
  constructor(private prisma: PrismaService) {}

  config() {
    const provider = (process.env.SPEECH_PROVIDER || 'browser-web-speech').trim();
    return {
      provider,
      serverSideRecognition: false,
      cloudFallback: false,
      secureContextRequired: true,
      recommendedBrowsers: ['Google Chrome', 'Microsoft Edge'],
      languages: [
        { code: 'ta-IN', label: 'Tamil (India)' },
        { code: 'en-IN', label: 'English (India)' },
      ],
      controls: ['start', 'pause', 'resume', 'stop', 'review', 'insert-at-cursor'],
      limitations:
        'Recognition runs in the browser using the Web Speech API (Chrome or Edge recommended). It requires microphone permission and, in most browsers, an internet connection because audio is processed by the browser vendor. Accents, case names and legal terms may be misrecognised; always review the transcript before inserting. Audio is not stored by Advocate Desk; only a length/count log is kept.',
      status: 'browser-dependent',
    };
  }

  async log(advocateId: string, body: any) {
    const language = String(body?.language || 'en-IN').slice(0, 20);
    const provider = String(body?.provider || process.env.SPEECH_PROVIDER || 'browser-web-speech').slice(0, 60);
    const transcriptLength = Math.max(0, Math.min(2_000_000, Number(body?.transcriptLength) || 0));
    const durationMs = body?.durationMs == null ? null : Math.max(0, Number(body.durationMs) || 0);
    const status = String(body?.status || 'COMPLETED').slice(0, 30);
    const error = body?.error ? String(body.error).slice(0, 500) : null;
    const documentId = body?.documentId ? String(body.documentId) : null;

    if (documentId) {
      const owned = await this.prisma.document.findFirst({
        where: { id: documentId, advocateId, deletedAt: null },
        select: { id: true },
      });
      if (!owned) {
        return { success: false, ignored: true, reason: 'Document not found for this advocate' };
      }
    }

    const log = await this.prisma.speechRecognitionLog.create({
      data: {
        advocateId,
        documentId,
        language,
        provider,
        transcriptLength,
        durationMs,
        status,
        error,
      },
    });
    return { success: true, id: log.id };
  }
}

@Controller('speech')
@UseGuards(JwtAuthGuard)
export class SpeechController {
  constructor(private speech: SpeechService) {}

  @Get('config')
  config() {
    return this.speech.config();
  }

  @Post('log')
  log(@Req() req: any, @Body() body: any) {
    return this.speech.log(req.user.id, body);
  }
}
