import type { Api } from './types';
import { demoApi } from './demo';
import { supabaseApi } from './supabase';

export const DATA_MODE = (import.meta.env.VITE_DATA_MODE as string) === 'supabase' ? 'supabase' : 'demo';

export const api: Api = DATA_MODE === 'supabase' ? supabaseApi : demoApi;
export type { Api, Snapshot } from './types';
