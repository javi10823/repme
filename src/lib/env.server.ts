import 'server-only';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new ApiError(503, 'SERVICE_NOT_CONFIGURED', `Missing server configuration: ${name}`);
  return v;
}
export const env = {
  get supabaseUrl() { return need('NEXT_PUBLIC_SUPABASE_URL'); },
  get publishableKey() { return need('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'); },
  get secretKey() { return need('SUPABASE_SECRET_KEY'); },
  get ownerId() { return need('DEMO_OWNER_USER_ID'); },
  get openaiKey() { return need('OPENAI_API_KEY'); },
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public run_id?: string) {
    super(message);
  }
  /** Optional extra context for repme_logs (sanitized by handle(); allow-listed keys only, never bodies or names). */
  logCtx?: Record<string, unknown>;
  /** Optional response headers (e.g. Retry-After on 429 RATE_LIMITED). */
  headers?: Record<string, string>;
}
