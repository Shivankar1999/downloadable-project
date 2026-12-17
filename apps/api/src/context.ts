import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { TRPCError } from '@trpc/server';

export type Context = {
  supabase: SupabaseClient;
  userId: string | null;
};

export async function createContext(request: Request): Promise<Context> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured.');

  const authorization = request.headers.get('authorization');
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  const supabase = createClient(url, key, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  if (!token) return { supabase, userId: null };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return { supabase, userId: null };
  return { supabase, userId: data.user.id };
}

export function requireUser(context: Context) {
  if (!context.userId) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in to continue.' });
  return context.userId;
}
