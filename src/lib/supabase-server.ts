import 'server-only';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { env, ApiError } from './env.server';

let _admin: SupabaseClient | null = null;
/** Admin client: bypasses RLS. EVERY query must filter by user_id = authenticated user. */
export function admin(): SupabaseClient {
  if (!_admin) _admin = createClient(env.supabaseUrl, env.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return _admin;
}

/** Client acting AS the user (RLS + Storage policies apply). */
export function userClient(token: string): SupabaseClient {
  return createClient(env.supabaseUrl, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function bearer(req: Request): string {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  if (!m) throw new ApiError(401, 'UNAUTHORIZED', 'Missing bearer token');
  return m[1];
}

export async function requireUser(req: Request): Promise<{ user: User; token: string }> {
  const token = bearer(req);
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired session');
  return { user: data.user, token };
}

export function requireOwner(user: User) {
  if (user.id !== env.ownerId) throw new ApiError(403, 'FORBIDDEN', 'This operation is restricted to the owner');
}

export function handle<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      if (e instanceof ApiError) {
        return NextResponse.json({ code: e.code, message: e.message, run_id: e.run_id }, { status: e.status });
      }
      console.error('unhandled', e instanceof Error ? e.message : e);
      return NextResponse.json({ code: 'INTERNAL', message: 'Unexpected server error' }, { status: 500 });
    }
  };
}
