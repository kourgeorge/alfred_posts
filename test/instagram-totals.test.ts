import { describe, expect, it } from 'vitest';
import type { Draft } from '../lib/state.ts';
import { instagramTotals } from '../web/pages/Overview.tsx';

const now = new Date('2026-12-03T12:00:00Z');
const day = 86_400_000;
const post = (daysAgo: number | null, likes: number): Draft => ({
  published_at: daysAgo === null ? null : new Date(now.getTime() - daysAgo * day).toISOString(),
  instagram: { status: 'published', stats: { like_count: likes, comments_count: 1, reach: 10 } },
} as Draft);

describe('instagramTotals', () => {
  it('counts only posts from the last 30 days', () => {
    expect(instagramTotals([post(5, 3), post(60, 100), post(null, 50)], now)).toEqual({ posts: 1, likes: 3, comments: 1, reach: 10 });
  });
});
