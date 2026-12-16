import { Module } from '@nestjs/common';
import { SpeechController, SpeechService } from './speech.service';

@Module({
  controllers: [SpeechController],
  providers: [SpeechService],
  exports: [SpeechService],
})
export class SpeechModule {}
