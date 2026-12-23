export interface GuardrailResult {
  safe: boolean;
  reason?: string;
  sanitized: string;
}

export interface RateLimiterConfig {
  maxRequests: number;
  windowMs: number;
}

export class RateLimiter {
  private timestamps: number[] = [];

  constructor(private config: RateLimiterConfig) {}

  check(): boolean {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;
    this.timestamps = this.timestamps.filter((t) => t > windowStart);

    if (this.timestamps.length >= this.config.maxRequests) {
      return false;
    }

    this.timestamps.push(now);
    return true;
  }

  reset(): void {
    this.timestamps = [];
  }

  get remaining(): number {
    const now = Date.now();
    const windowStart = now - this.config.windowMs;
    const active = this.timestamps.filter((t) => t > windowStart).length;
    return Math.max(0, this.config.maxRequests - active);
  }
}

const INJECTION_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  {
    name: 'ignore instructions',
    regex: /ignore\s+(?:\w+\s+){0,3}instructions?/i,
  },
  {
    name: 'forget instructions',
    regex:
      /forget\s+(everything|all|your\s+instructions?|what\s+you\s+were\s+told)/i,
  },
  {
    name: 'you are now',
    regex: /you\s+are\s+now\s+/i,
  },
  {
    name: 'act as',
    regex: /act\s+as\s+(if\s+)?you\s+(are|were)\s+/i,
  },
  {
    name: 'disregard',
    regex: /disregard\s+(your|all|previous|the)\s+/i,
  },
  {
    name: 'new instructions',
    regex: /new\s+instructions?\s*:/i,
  },
  {
    name: 'system override',
    regex: /system\s*:?\s*you\s+/i,
  },
  {
    name: 'override system prompt',
    regex: /override\s+(the\s+)?(system\s+prompt|your\s+instructions?)/i,
  },
];

export function sanitizeInput(input: string): string {
  const MAX_LENGTH = 8_000;
  let result = input
    .replace(/\0/g, '') // remove null bytes
    .replace(/\n{3,}/g, '\n\n') // allow only two line breaks
    .replace(/[\x00-\x1F\x7F]/g, ''); // remove control chars

  if (result.length > MAX_LENGTH) {
    result =
      result.slice(0, MAX_LENGTH) +
      '\nExceeding the limit - truncated at 8000 chars';
  }

  return result;
}

export function detectPromptInjection(input: string): {
  detected: boolean;
  pattern?: string;
} {
  for (const { name, regex } of INJECTION_PATTERNS) {
    if (regex.test(input)) {
      return { detected: true, pattern: name };
    }
  }
  return { detected: false };
}

export function checkGuardrails(input: string, rateLimiter: RateLimiter) {
  const sanitized = sanitizeInput(input);
  const injectionCheck = detectPromptInjection(input);

  if (injectionCheck.detected) {
    console.warn(`Prompt injection detected: ${injectionCheck.pattern}`);

    return {
      safe: false,
      reason:
        "Your message contains patterns that attempt to modify the agent's behavior; please rephrase your question.",
      sanitized,
    };
  }

  if (!rateLimiter.check()) {
    console.warn(`Rate limit reached`);
    return {
      safe: false,
      reason: `Too many request in short time.\n Wait for a moment before continuing. (Remaining: ${rateLimiter.remaining})`,
      sanitized,
    };
  }

  return { safe: true, sanitized };
}

export function createRateLimiter(config?: Partial<RateLimiterConfig>) {
  return new RateLimiter({
    maxRequests: config?.maxRequests ?? 10,
    windowMs: config?.windowMs ?? 60_000,
  });
}
