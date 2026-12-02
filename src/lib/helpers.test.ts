import { describe, expect, it } from 'vitest';
import { friendlyError, isRateLimited } from './errors';
import { formatDate } from './format';
import { coverUrl } from './images';
import { extractInviteCode, inviteLink } from './invite';
import { radarLabelPoint, radarPoint } from './radar';
import { safeNext } from './redirect';
import { spinPool, tasteSimilarity } from './scoring';
import { inviteCodeSchema, profileSchema, reviewSchema, signUpSchema, gameSchema } from './validation';

describe('safeNext (open-redirect guard)', () => {
  it.each([
    ['/squads/abc', '/squads/abc'],
    ['/join/a1b2c3d4e5f6?x=1', '/join/a1b2c3d4e5f6?x=1'],
    [null, '/'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['javascript:alert(1)', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});

describe('invite links', () => {
  it('pulls the code out of a pasted link or takes a bare code', () => {
    expect(extractInviteCode('https://playsuggest.app/join/A1B2C3D4E5F6')).toBe('a1b2c3d4e5f6');
    expect(extractInviteCode('  a1b2c3d4e5f6 ')).toBe('a1b2c3d4e5f6');
    expect(extractInviteCode('not a code')).toBe('not a code');
  });

  it('builds a link on the current origin', () => {
    expect(inviteLink('a1b2c3d4e5f6', 'https://example.test')).toBe('https://example.test/join/a1b2c3d4e5f6');
  });
});

describe('coverUrl', () => {
  const original = 'https://media.rawg.io/media/games/511/5118aff.jpg';

  it('asks RAWG for a resized image', () => {
    expect(coverUrl(original)).toBe('https://media.rawg.io/media/resize/640/-/games/511/5118aff.jpg');
    expect(coverUrl(original, 1280)).toContain('/resize/1280/-/');
  });

  it('leaves other hosts and already-resized URLs alone', () => {
    expect(coverUrl('https://example.test/x.jpg')).toBe('https://example.test/x.jpg');
    const resized = coverUrl(original);
    expect(coverUrl(resized)).toBe(resized);
  });
});

describe('formatDate', () => {
  it('treats date-only strings as calendar dates, not UTC instants', () => {
    // Would be 25 October in the Americas if parsed as UTC midnight.
    expect(formatDate('2018-10-26', { day: 'numeric' })).toBe('26');
  });
});

describe('radar geometry', () => {
  it('puts the first category straight up and clamps out-of-range values', () => {
    expect(radarPoint(0, 10, 10, 100, 150)).toEqual({ x: 150, y: 50 });
    expect(radarPoint(0, 15, 10, 100, 150)).toEqual({ x: 150, y: 50 });
    expect(radarPoint(0, -3, 10, 100, 150)).toEqual({ x: 150, y: 150 });
  });

  it('places labels outside the chart', () => {
    expect(radarLabelPoint(0, 122, 150).y).toBeCloseTo(28);
  });
});

describe('tasteSimilarity', () => {
  it('compares priorities, not slider strength', () => {
    const a = { gameplay: 2, graphics: 2, story: 8, sound: 2, value: 2 };
    const b = { gameplay: 4, graphics: 4, story: 10, sound: 4, value: 4 };
    const opposite = { gameplay: 10, graphics: 10, story: 0, sound: 10, value: 10 };
    expect(tasteSimilarity(a, a)).toBe(100);
    expect(tasteSimilarity(a, b)).toBeGreaterThan(90);
    expect(tasteSimilarity(a, opposite)).toBeLessThan(50);
  });
});

describe('spinPool', () => {
  const picks = [1, 2, 3, 4].map((n) => ({ game: { id: `g${n}` }, score: 9 - n }));

  it('uses the top picks before anyone votes', () => {
    expect(spinPool(picks, new Map(), 2).map((p) => p.game.id)).toEqual(['g1', 'g2']);
  });

  it('uses only voted games once there are votes, weighted by votes', () => {
    const pool = spinPool(picks, new Map([['g3', 2], ['g4', 1]]));
    expect(pool.map((p) => [p.game.id, p.score])).toEqual([['g3', 9], ['g4', 7]]);
  });
});

describe('friendlyError', () => {
  it('maps database codes to messages players can act on', () => {
    expect(friendlyError({ code: 'PT429', message: 'raw' })).toMatch(/going a bit fast/);
    expect(friendlyError({ code: '23505' })).toMatch(/already/);
    expect(friendlyError({ message: 'new row violates row-level security policy for table "x"' })).toMatch(/permission/);
    expect(friendlyError({ message: 'Failed to fetch' })).toMatch(/connection/);
  });

  it('shows messages written for players by our SQL functions as they are', () => {
    expect(friendlyError({ code: 'PT404', message: 'That invite link is not valid' })).toBe('That invite link is not valid');
  });

  it('spots rate limiting', () => {
    expect(isRateLimited({ code: 'PT429' })).toBe(true);
    expect(isRateLimited(new Error('x'))).toBe(false);
  });
});

describe('validation mirrors the database constraints', () => {
  const review = {
    title: 'Great', content: '', rating: 8,
    gameplay_rating: 8, graphics_rating: 8, story_rating: 8, sound_rating: 8, value_rating: 8,
  };

  it('accepts a quick review with no body text', () => {
    expect(reviewSchema.safeParse(review).success).toBe(true);
  });

  it.each([
    [{ title: 'x' }],
    [{ title: 'x'.repeat(81) }],
    [{ rating: 0 }],
    [{ rating: 11 }],
    [{ story_rating: 7.5 }],
    [{ content: 'x'.repeat(4001) }],
  ])('rejects %j', (change) => {
    expect(reviewSchema.safeParse({ ...review, ...change }).success).toBe(false);
  });

  it('normalises usernames and rejects bad ones', () => {
    expect(signUpSchema.parse({ username: ' Night_Owl ', email: 'a@b.test', password: '12345678' }).username).toBe('night_owl');
    expect(signUpSchema.safeParse({ username: 'no spaces', email: 'a@b.test', password: '12345678' }).success).toBe(false);
  });

  it('requires at least one taste weight', () => {
    const zero = {
      username: 'ana', platforms: [],
      taste_gameplay: 0, taste_graphics: 0, taste_story: 0, taste_sound: 0, taste_value: 0,
    };
    expect(profileSchema.safeParse(zero).success).toBe(false);
    expect(profileSchema.safeParse({ ...zero, taste_story: 1 }).success).toBe(true);
  });

  it('only accepts https cover images', () => {
    const game = {
      title: 'X', description: '', developer: 'D', publisher: 'P', genre: 'G', platform: ['PC'], release_date: null,
      gameplay_score: 5, graphics_score: 5, story_score: 5, sound_score: 5, value_score: 5,
    };
    expect(gameSchema.safeParse({ ...game, image_url: 'https://example.test/a.jpg' }).success).toBe(true);
    expect(gameSchema.safeParse({ ...game, image_url: '' }).success).toBe(true);
    expect(gameSchema.safeParse({ ...game, image_url: 'javascript:alert(1)' }).success).toBe(false);
    expect(gameSchema.safeParse({ ...game, image_url: 'http://example.test/a.jpg' }).success).toBe(false);
  });

  it('accepts only 12-hex-digit invite codes', () => {
    expect(inviteCodeSchema.safeParse('A1B2C3D4E5F6').success).toBe(true);
    expect(inviteCodeSchema.safeParse('a1b2c3').success).toBe(false);
  });
});
