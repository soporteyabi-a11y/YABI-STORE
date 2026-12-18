import {createClient, type SupabaseClient} from '@supabase/supabase-js';

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
export const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
export const renderApiUrl =
  ((import.meta.env.VITE_RENDER_API_URL as string | undefined)?.trim() || '').replace(/\/+$/, '');

export const YABI_CLIENT_TAG = 'yabi-web-f3';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
      global: {
        headers: {
          'X-Client-Info': YABI_CLIENT_TAG,
        },
      },
    })
  : null;
