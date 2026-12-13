import { getSupabaseClient } from '../lib/supabase';
import type { GlobalSearchCategory, GlobalSearchResult } from '../types/chat';

const RECENT_SEARCHES_KEY = 'buzzchat_recent_searches_v1';
const MAX_RECENT_SEARCHES = 8;

export interface GlobalSearchParams {
  query: string;
  category?: GlobalSearchCategory;
  dateFrom?: string | null;
  senderId?: string | null;
  conversationId?: string | null;
  fileType?: 'all' | 'image' | 'audio' | 'video' | 'document';
  limit?: number;
  offset?: number;
}

export const searchService = {
  async searchGlobal(params: GlobalSearchParams): Promise<{
    results: GlobalSearchResult[];
    missingRpc: boolean;
  }> {
    const clean = params.query.trim();
    if (!clean) {
      return { results: [], missingRpc: false };
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('search_global', {
      p_query: clean,
      p_category: params.category || 'all',
      p_date_from: params.dateFrom || null,
      p_sender_id: params.senderId || null,
      p_conversation_id: params.conversationId || null,
      p_file_type: params.fileType && params.fileType !== 'all' ? params.fileType : null,
      p_limit: params.limit ?? 25,
      p_offset: params.offset ?? 0,
    });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PGRST202' || code === '42883') {
        return { results: [], missingRpc: true };
      }
      throw error;
    }

    return {
      results: (data ?? []) as GlobalSearchResult[],
      missingRpc: false,
    };
  },

  getRecentSearches(): string[] {
    try {
      const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, MAX_RECENT_SEARCHES)
        : [];
    } catch {
      return [];
    }
  },

  addRecentSearch(query: string): string[] {
    const clean = query.trim();
    if (clean.length < 2) return this.getRecentSearches();
    const existing = this.getRecentSearches().filter(
      (q) => q.toLowerCase() !== clean.toLowerCase()
    );
    const next = [clean, ...existing].slice(0, MAX_RECENT_SEARCHES);
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    return next;
  },

  clearRecentSearches(): void {
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // Ignore storage errors
    }
  },
};
