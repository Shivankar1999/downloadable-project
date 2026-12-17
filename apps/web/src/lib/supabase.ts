'use client';

import { createBrowserClient } from '@supabase/ssr';
import { supabasePublishableKey, supabaseUrl } from './supabase/config';

export const supabase = createBrowserClient(supabaseUrl, supabasePublishableKey);
