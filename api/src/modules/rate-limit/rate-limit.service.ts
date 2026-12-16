import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  limit: number;
  used: number;
  store: 'redis' | 'memory';
};

type MemoryEntry = { count: number; resetAt: number };

/**
 * Shared (Redis) rate limiter with a process-local emergency fallback.
 *
 * The atomic Lua script increments the counter and sets the expiry in one
 * round-trip, so concurrent requests on different API instances share one
 * counter. If Redis is unreachable the limiter degrades to per-instance memory
 * and reports `distributed: false`; account lockout in the database remains an
 * independent protection layer.
 */
@Injectable()
export class RateLimitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RateLimitService.name);
  private redis: Redis | null = null;
  private readonly memory = new Map<string, MemoryEntry>();
  private lastRedisError: string | null = null;
  private redisDownSince: number | null = null;
  private lastLogAt = 0;

  private get redisUrl(): string {
    return String(process.env.REDIS_URL || '').trim();
  }

  private get legacyRedisUrl(): string {
    if (String(process.env.REDIS_DISABLED || '').toLowerCase() === 'true') return '';
    const host = String(process.env.REDIS_HOST || '').trim();
    if (!host) return '';
    const port = Number(process.env.REDIS_PORT || 6379);
    return `redis://${host}:${port}`;
  }

  onModuleInit() {
    const url = this.redisUrl || this.legacyRedisUrl;
    if (!url) {
      this.logger.warn(
        'Redis is not configured. Rate limiting uses per-instance memory only; set REDIS_URL for distributed protection.',
      );
      return;
    }
    try {
      this.redis = new Redis(url, {
        lazyConnect: true,
        connectTimeout: 3000,
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
        retryStrategy: (times) => Math.min(times * 500, 5000),
        tls: url.startsWith('rediss://') ? {} : undefined,
      });
      this.redis.on('error', (error) => {
        this.lastRedisError = String(error?.message || error).slice(0, 300);
        this.redisDownSince = this.redisDownSince || Date.now();
        const now = Date.now();
        if (now - this.lastLogAt > 30_000) {
          this.logger.warn(`Redis rate-limit store unavailable: ${this.lastRedisError}`);
          this.lastLogAt = now;
        }
      });
      this.redis.on('ready', () => {
        this.lastRedisError = null;
        this.redisDownSince = null;
        this.logger.log('Redis rate-limit store connected.');
      });
      this.redis.connect().catch((error) => {
        this.lastRedisError = String(error?.message || error).slice(0, 300);
        this.redisDownSince = Date.now();
        this.logger.warn(`Could not connect to Redis: ${this.lastRedisError}`);
      });
    } catch (error: any) {
      this.lastRedisError = String(error?.message || error).slice(0, 300);
      this.logger.warn(`Redis configuration is invalid: ${this.lastRedisError}`);
      this.redis = null;
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
    }
  }

  /** Atomic INCR + PEXPIRE, shared by every API instance. */
  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const safeLimit = Math.max(1, Math.floor(limit));
    const windowMs = Math.max(1000, Math.floor(windowSeconds * 1000));

    if (this.redis && this.redis.status === 'ready') {
      try {
        const script = `
          local current = redis.call('INCR', KEYS[1])
          if current == 1 then
            redis.call('PEXPIRE', KEYS[1], ARGV[1])
          end
          local ttl = redis.call('PTTL', KEYS[1])
          if ttl < 0 then
            redis.call('PEXPIRE', KEYS[1], ARGV[1])
            ttl = tonumber(ARGV[1])
          end
          return {current, ttl}
        `;
        const result = (await this.redis.eval(script, 1, `rl:${key}`, String(windowMs))) as [number, number];
        const used = Number(result?.[0]) || 0;
        const ttl = Number(result?.[1]) || windowMs;
        return {
          allowed: used <= safeLimit,
          remaining: Math.max(0, safeLimit - used),
          resetAt: Date.now() + Math.max(0, ttl),
          limit: safeLimit,
          used,
          store: 'redis',
        };
      } catch (error: any) {
        this.lastRedisError = String(error?.message || error).slice(0, 300);
        this.redisDownSince = this.redisDownSince || Date.now();
        this.logger.warn(`Redis rate-limit operation failed; using local fallback: ${this.lastRedisError}`);
      }
    }

    return this.consumeMemory(key, safeLimit, windowMs);
  }

  async reset(key: string): Promise<void> {
    this.memory.delete(key);
    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.del(`rl:${key}`);
      } catch (error: any) {
        this.lastRedisError = String(error?.message || error).slice(0, 300);
      }
    }
  }

  async status(): Promise<{
    configured: boolean;
    connected: boolean;
    distributed: boolean;
    store: 'redis' | 'memory';
    error: string | null;
    downSince: string | null;
  }> {
    let connected = false;
    if (this.redis) {
      try {
        const pong = await this.redis.ping();
        connected = pong === 'PONG';
        if (connected) {
          this.lastRedisError = null;
          this.redisDownSince = null;
        }
      } catch (error: any) {
        connected = false;
        this.lastRedisError = String(error?.message || error).slice(0, 300);
        this.redisDownSince = this.redisDownSince || Date.now();
      }
    }
    return {
      configured: Boolean(this.redisUrl || this.legacyRedisUrl),
      connected,
      distributed: connected,
      store: connected ? 'redis' : 'memory',
      error: connected ? null : this.lastRedisError,
      downSince: this.redisDownSince ? new Date(this.redisDownSince).toISOString() : null,
    };
  }

  private consumeMemory(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const entry = this.memory.get(key);
    if (!entry || entry.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.memory.set(key, fresh);
      this.prune(now);
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        resetAt: fresh.resetAt,
        limit,
        used: 1,
        store: 'memory',
      };
    }
    entry.count += 1;
    this.memory.set(key, entry);
    return {
      allowed: entry.count <= limit,
      remaining: Math.max(0, limit - entry.count),
      resetAt: entry.resetAt,
      limit,
      used: entry.count,
      store: 'memory',
    };
  }

  private prune(now: number) {
    if (this.memory.size < 5000) return;
    for (const [key, entry] of this.memory) {
      if (entry.resetAt <= now) this.memory.delete(key);
    }
  }
}