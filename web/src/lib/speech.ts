// Browser Speech-to-Text Dictation Helper for Advocate Desk
// Supports Tamil (ta-IN) and English India (en-IN), plus en-US as an extra.
//
// Recognition runs through the browser Web Speech API. Chrome and Edge are
// recommended. A secure context (HTTPS, or localhost during development) is
// required by the browser for microphone access. No audio is recorded or
// uploaded by Advocate Desk; the browser vendor processes the microphone
// stream directly.

export type SpeechLanguage = 'ta-IN' | 'en-IN' | 'en-US';

/**
 * Explicit, user-visible dictation states. The UI maps these to labels:
 * idle → Ready, starting → Processing, listening → Listening,
 * paused → Paused, processing → Processing, denied → Permission denied,
 * unsupported → Recognition unavailable, error → Error.
 */
export type SpeechStatus =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'paused'
  | 'processing'
  | 'completed'
  | 'denied'
  | 'unsupported'
  | 'error';

export interface SpeechRecognitionResultPayload {
  transcript: string;
  isFinal: boolean;
}

export const SPEECH_STATUS_LABELS: Record<SpeechStatus, string> = {
  idle: 'Ready',
  starting: 'Starting…',
  listening: 'Listening…',
  paused: 'Paused',
  processing: 'Processing…',
  completed: 'Completed',
  denied: 'Microphone permission denied',
  unsupported: 'Recognition unavailable',
  error: 'Error',
};

export class LegalSpeechDictation {
  private recognition: any = null;
  private isListening = false;
  private manualStop = true;
  private language: SpeechLanguage = 'ta-IN';
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private restartAttempts = 0;
  /** Guards against the same final result object being emitted twice. */
  private processedFinalResults = new WeakSet<object>();
  private status: SpeechStatus = 'idle';
  /** True between the first start() and stop(); drives resume/retry UI. */
  private sessionActive = false;

  public onTranscript?: (text: string, isFinal: boolean) => void;
  public onError?: (error: string) => void;
  /** Legacy listening flag used by older callers. */
  public onStateChange?: (listening: boolean) => void;
  /** Rich status updates for the Phase 4 controls. */
  public onStatusChange?: (status: SpeechStatus, detail?: string) => void;

  constructor() {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;
    this.recognition.lang = this.language;

    this.recognition.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript || '';
        if (!piece) continue;
        if (result.isFinal) {
          if (this.processedFinalResults.has(result)) continue;
          this.processedFinalResults.add(result);
          finalTranscript += piece;
        } else {
          interimTranscript += piece;
        }
      }

      if (finalTranscript && this.onTranscript) {
        this.restartAttempts = 0;
        this.setStatus('listening');
        this.onTranscript(finalTranscript, true);
      } else if (interimTranscript && this.onTranscript) {
        this.onTranscript(interimTranscript, false);
      }
    };

    this.recognition.onerror = (event: any) => {
      const code = String(event?.error || 'unknown');
      if (code === 'no-speech' || code === 'aborted') {
        // Silence/abort is normal; onend decides whether to resume.
        return;
      }
      const messages: Record<string, string> = {
        'not-allowed':
          'Microphone permission was denied. Allow microphone access for this site in the browser settings, then try again.',
        'service-not-allowed':
          'Speech recognition is blocked by the browser, an extension, or the network. Use Chrome or Edge over HTTPS and try again.',
        'audio-capture':
          'No microphone was found. Connect a microphone and try again.',
        network:
          'Speech recognition needs a network connection (audio is processed by the browser vendor). Check your connection and retry.',
        'language-not-supported':
          'The selected dictation language is not supported by this browser. Try English or update Chrome/Edge.',
      };
      const fatal = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(
        code,
      );
      if (fatal) {
        this.isListening = false;
        this.manualStop = true;
        this.sessionActive = false;
        this.clearRestart();
        this.setStatus(code === 'not-allowed' ? 'denied' : 'error');
        if (this.onStateChange) this.onStateChange(false);
      } else {
        this.setStatus('error');
      }
      if (this.onError) {
        this.onError(messages[code] || `Speech recognition error: ${code}`);
      }
    };

    this.recognition.onstart = () => {
      this.isListening = true;
      this.restartAttempts = 0;
      this.setStatus('listening');
      if (this.onStateChange) this.onStateChange(true);
    };

    this.recognition.onend = () => {
      // Chrome ends recognition after long pauses or network interruptions.
      // Resume only when the user has not explicitly stopped.
      if (this.isListening && !this.manualStop) {
        this.setStatus('processing');
        this.scheduleRestart();
      } else {
        this.isListening = false;
        if (this.onStateChange) this.onStateChange(false);
        this.setStatus(this.sessionActive ? 'paused' : 'idle');
      }
    };
  }

  private setStatus(status: SpeechStatus, detail?: string) {
    this.status = status;
    if (this.onStatusChange) this.onStatusChange(status, detail);
  }

  private clearRestart() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private scheduleRestart() {
    this.clearRestart();
    if (!this.isListening || this.manualStop) return;
    const delay = Math.min(250 + this.restartAttempts * 500, 3000);
    this.restartAttempts = Math.min(this.restartAttempts + 1, 6);
    this.restartTimer = setTimeout(() => {
      if (!this.isListening || this.manualStop || !this.recognition) return;
      try {
        this.recognition.lang = this.language;
        this.recognition.start();
      } catch {
        // A second start while the engine is still closing aborts harmlessly;
        // try once more shortly after.
        this.scheduleRestart();
      }
    }, delay);
  }

  public isSupported(): boolean {
    return Boolean(this.recognition) && this.isSecureContext();
  }

  public isSecureContext(): boolean {
    if (typeof window === 'undefined') return false;
    const host = window.location?.hostname || '';
    return Boolean(window.isSecureContext) || host === 'localhost' || host === '127.0.0.1';
  }

  public unsupportedReason(): string {
    if (!this.recognition) {
      return 'Speech recognition is not available in this browser. Use Google Chrome or Microsoft Edge.';
    }
    if (!this.isSecureContext()) {
      return 'Microphone access requires HTTPS. Open the application over a secure connection.';
    }
    return '';
  }

  public setLanguage(lang: SpeechLanguage): void {
    if (this.language === lang) return;
    this.language = lang;
    if (!this.recognition) return;
    this.recognition.lang = lang;
    // Changing language while listening requires a fresh recognition session.
    if (this.isListening) {
      this.clearRestart();
      this.manualStop = true;
      this.sessionActive = true;
      try {
        this.recognition.stop();
      } catch {}
      setTimeout(() => {
        this.manualStop = false;
        this.isListening = true;
        this.scheduleRestart();
      }, 150);
    }
  }

  public start(): boolean {
    if (!this.recognition) {
      this.setStatus('unsupported');
      if (this.onError) {
        this.onError('Speech recognition is not available in this browser. Use Chrome or Edge.');
      }
      return false;
    }
    if (!this.isSecureContext()) {
      this.setStatus('unsupported');
      if (this.onError) {
        this.onError('Microphone access requires a secure HTTPS connection.');
      }
      return false;
    }
    this.clearRestart();
    this.manualStop = false;
    this.isListening = true;
    this.sessionActive = true;
    this.setStatus('starting');
    try {
      this.recognition.lang = this.language;
      this.recognition.start();
      if (this.onStateChange) this.onStateChange(true);
      return true;
    } catch (err: any) {
      // InvalidStateError means recognition is already active.
      if (String(err?.name || '').includes('InvalidState')) {
        this.setStatus('listening');
        if (this.onStateChange) this.onStateChange(true);
        return true;
      }
      this.isListening = false;
      this.manualStop = true;
      this.sessionActive = false;
      this.setStatus('error');
      if (this.onStateChange) this.onStateChange(false);
      if (this.onError) {
        this.onError('Could not start voice recognition. Check microphone permission and try again.');
      }
      return false;
    }
  }

  /** Stop and release the microphone. Calling start() resumes later. */
  public stop(): void {
    if (!this.recognition) return;
    this.manualStop = true;
    this.isListening = false;
    this.sessionActive = false;
    this.clearRestart();
    try {
      this.recognition.stop();
    } catch {}
    if (this.onStateChange) this.onStateChange(false);
    this.setStatus('idle');
  }

  /** Pause dictation but keep the session resumable. Microphone is released. */
  public pause(): void {
    if (!this.recognition) return;
    this.manualStop = true;
    this.isListening = false;
    this.sessionActive = true;
    this.clearRestart();
    try {
      this.recognition.stop();
    } catch {}
    if (this.onStateChange) this.onStateChange(false);
    this.setStatus('paused');
  }

  /** Resume after pause (starts a fresh recognition session). */
  public resume(): boolean {
    return this.start();
  }

  /** Retry after a permission/network failure: clears the error and restarts. */
  public retry(): boolean {
    this.clearRestart();
    this.setStatus('starting');
    return this.start();
  }

  public getStatus(): {
    supported: boolean;
    listening: boolean;
    language: string;
    secureContext: boolean;
    status: SpeechStatus;
    sessionActive: boolean;
  } {
    return {
      supported: this.isSupported(),
      listening: this.isListening,
      language: this.language,
      secureContext: this.isSecureContext(),
      status: this.status,
      sessionActive: this.sessionActive,
    };
  }
}
