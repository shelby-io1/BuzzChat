import { getSupabaseClient } from '../lib/supabase';
import type { BuzzPost, BuzzVisibility } from '../types/chat';

export const buzzService = {
  async listFeed(
    currentUserId: string,
    limit = 50
  ): Promise<{ posts: BuzzPost[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from('buzz_posts')
      .select(
        `
        *,
        author:profiles!buzz_posts_author_id_fkey(*),
        likes:buzz_likes(post_id, user_id, created_at)
      `
      )
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { posts: [], missingTable: true };
      }
      throw error;
    }

    const rawPosts = (data ?? []) as BuzzPost[];
    if (rawPosts.length === 0) {
      return { posts: [], missingTable: false };
    }

    // Hydrate repost targets via a single batch query (avoids PostgREST self-join ambiguity)
    const repostTargetIds = Array.from(
      new Set(
        rawPosts
          .map((p) => p.repost_of_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const repostTargetMap = new Map<string, BuzzPost>();
    if (repostTargetIds.length > 0) {
      const { data: targets } = await supabase
        .from('buzz_posts')
        .select(
          `
          *,
          author:profiles!buzz_posts_author_id_fkey(*),
          likes:buzz_likes(post_id, user_id, created_at)
        `
        )
        .in('id', repostTargetIds);

      for (const t of (targets ?? []) as BuzzPost[]) {
        repostTargetMap.set(t.id, t);
      }
    }

    // Collect all canonical post IDs (original posts + reposted targets) for reply & repost counts
    const canonicalIds = Array.from(
      new Set([
        ...rawPosts.map((p) => (p.repost_of_id ? p.repost_of_id : p.id)),
        ...repostTargetIds,
      ])
    );

    const replyCountMap = new Map<string, number>();
    const repostCountMap = new Map<string, number>();
    const myRepostIdMap = new Map<string, string>();

    if (canonicalIds.length > 0) {
      const [repliesRes, repostsRes] = await Promise.all([
        supabase
          .from('buzz_posts')
          .select('parent_id')
          .in('parent_id', canonicalIds),
        supabase
          .from('buzz_posts')
          .select('id, repost_of_id, author_id')
          .in('repost_of_id', canonicalIds),
      ]);

      for (const row of repliesRes.data ?? []) {
        const pid = row.parent_id as string | null;
        if (pid) replyCountMap.set(pid, (replyCountMap.get(pid) ?? 0) + 1);
      }

      for (const row of repostsRes.data ?? []) {
        const tid = row.repost_of_id as string | null;
        if (!tid) continue;
        repostCountMap.set(tid, (repostCountMap.get(tid) ?? 0) + 1);
        if (row.author_id === currentUserId) {
          myRepostIdMap.set(tid, row.id as string);
        }
      }
    }

    const hydrated: BuzzPost[] = rawPosts
      .map((post): BuzzPost | null => {
        if (post.repost_of_id) {
          const target = repostTargetMap.get(post.repost_of_id) ?? null;
          // Skip orphaned repost if target is not visible (e.g. private account)
          if (!target) return null;
          return {
            ...post,
            repost_of: {
              ...target,
              reply_count: replyCountMap.get(target.id) ?? 0,
              repost_count: repostCountMap.get(target.id) ?? 0,
              my_repost_id: myRepostIdMap.get(target.id) ?? null,
            },
          };
        }

        return {
          ...post,
          repost_of: null,
          reply_count: replyCountMap.get(post.id) ?? 0,
          repost_count: repostCountMap.get(post.id) ?? 0,
          my_repost_id: myRepostIdMap.get(post.id) ?? null,
        };
      })
      .filter((p): p is BuzzPost => p !== null);

    return { posts: hydrated, missingTable: false };
  },

  async listReplies(parentId: string): Promise<BuzzPost[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('buzz_posts')
      .select(
        `
        *,
        author:profiles!buzz_posts_author_id_fkey(*),
        likes:buzz_likes(post_id, user_id, created_at)
      `
      )
      .eq('parent_id', parentId)
      .order('created_at', { ascending: true })
      .limit(100);

    if (error) throw error;
    return (data ?? []) as BuzzPost[];
  },

  async createPost(
    authorId: string,
    content: string,
    options?: {
      visibility?: BuzzVisibility;
      allowedUserIds?: string[] | null;
      audienceLabel?: string | null;
    }
  ): Promise<BuzzPost> {
    const supabase = getSupabaseClient();
    const trimmed = content.trim();
    if (!trimmed) throw new Error('Write something before posting.');
    if (trimmed.length > 280) {
      throw new Error('Buzz posts must be 280 characters or fewer.');
    }

    const visibility: BuzzVisibility = options?.visibility ?? 'public';
    const allowedUserIds =
      visibility === 'custom' ? options?.allowedUserIds ?? [] : null;
    const audienceLabel =
      visibility === 'custom' ? options?.audienceLabel?.trim() || null : null;

    let { data, error } = await supabase
      .from('buzz_posts')
      .insert({
        author_id: authorId,
        content: trimmed,
        visibility,
        allowed_user_ids: allowedUserIds,
        audience_label: audienceLabel,
      })
      .select(
        `
        *,
        author:profiles!buzz_posts_author_id_fkey(*),
        likes:buzz_likes(post_id, user_id, created_at)
      `
      )
      .single();

    // Graceful fallback if new audience columns haven't been migrated yet
    if (
      error &&
      (error.code === '42703' || error.code === 'PGRST204' || error.code === '23514')
    ) {
      const retry = await supabase
        .from('buzz_posts')
        .insert({
          author_id: authorId,
          content: trimmed,
        })
        .select(
          `
          *,
          author:profiles!buzz_posts_author_id_fkey(*),
          likes:buzz_likes(post_id, user_id, created_at)
        `
        )
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    return {
      ...(data as BuzzPost),
      visibility: (data as BuzzPost).visibility ?? visibility,
      allowed_user_ids: (data as BuzzPost).allowed_user_ids ?? allowedUserIds,
      audience_label: (data as BuzzPost).audience_label ?? audienceLabel,
      repost_of: null,
      reply_count: 0,
      repost_count: 0,
      my_repost_id: null,
    };
  },

  async createReply(
    authorId: string,
    parentId: string,
    content: string
  ): Promise<BuzzPost> {
    const supabase = getSupabaseClient();
    const trimmed = content.trim();
    if (!trimmed) throw new Error('Reply cannot be empty.');
    if (trimmed.length > 280) {
      throw new Error('Replies must be 280 characters or fewer.');
    }

    const { data, error } = await supabase
      .from('buzz_posts')
      .insert({
        author_id: authorId,
        parent_id: parentId,
        content: trimmed,
      })
      .select(
        `
        *,
        author:profiles!buzz_posts_author_id_fkey(*),
        likes:buzz_likes(post_id, user_id, created_at)
      `
      )
      .single();

    if (error) throw error;
    return data as BuzzPost;
  },

  async toggleLike(
    postId: string,
    userId: string,
    currentlyLiked: boolean
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (currentlyLiked) {
      const { error } = await supabase
        .from('buzz_likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('buzz_likes')
        .upsert(
          { post_id: postId, user_id: userId },
          { onConflict: 'post_id,user_id', ignoreDuplicates: true }
        );
      if (error) throw error;
    }
  },

  async toggleRepost(
    targetPostId: string,
    userId: string,
    existingRepostId?: string | null
  ): Promise<string | null> {
    const supabase = getSupabaseClient();
    if (existingRepostId) {
      const { error } = await supabase
        .from('buzz_posts')
        .delete()
        .eq('id', existingRepostId)
        .eq('author_id', userId);
      if (error) throw error;
      return null;
    }

    const { data, error } = await supabase
      .from('buzz_posts')
      .insert({
        author_id: userId,
        repost_of_id: targetPostId,
        content: '',
      })
      .select('id')
      .single();

    if (error) throw error;
    return (data?.id as string) ?? null;
  },

  async deletePost(postId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('buzz_posts').delete().eq('id', postId);
    if (error) throw error;
  },
};
