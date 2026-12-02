import { describe, expect, it } from 'vitest';
import {
  EQUAL_TASTE,
  categoryScores,
  compareScores,
  displayScore,
  forYou,
  hiddenGems,
  inferTaste,
  leaderboard,
  matchReasons,
  personalScore,
  pickWeighted,
  playableByAll,
  rankForGroup,
  topRated,
  trending,
  type SquadMemberTaste,
} from './scoring';
import { makeGame, makeReview } from '../test/fixtures';
import type { Taste } from '../types';

const storyLover: Taste = { gameplay: 3, graphics: 1, story: 10, sound: 4, value: 2 };
const graphicsLover: Taste = { gameplay: 4, graphics: 10, story: 1, sound: 3, value: 2 };

const narrative = makeGame({
  title: 'Narrative',
  gameplay_score: 6, graphics_score: 5, story_score: 9.5, sound_score: 8, value_score: 7,
});
const spectacle = makeGame({
  title: 'Spectacle',
  gameplay_score: 7, graphics_score: 9.8, story_score: 4, sound_score: 8, value_score: 6,
});

describe('categoryScores', () => {
  it('uses the seeded scores when there are no reviews', () => {
    expect(categoryScores(narrative)).toEqual({ gameplay: 6, graphics: 5, story: 9.5, sound: 8, value: 7 });
  });

  it('blends reviews with the seed as if the seed were two reviews', () => {
    const game = makeGame({
      review_count: 2,
      avg_rating: 10,
      avg_gameplay: 10, avg_graphics: 10, avg_story: 10, avg_sound: 10, avg_value: 10,
    });
    // (2 × 10 + 2 × 7) / 4 = 8.5
    expect(categoryScores(game)?.gameplay).toBe(8.5);
  });

  it('trusts reviews alone when the game has no seeded scores', () => {
    const game = makeGame({
      gameplay_score: 0, graphics_score: 0, story_score: 0, sound_score: 0, value_score: 0,
      review_count: 1, avg_rating: 6, avg_gameplay: 6, avg_graphics: 5, avg_story: 4, avg_sound: 3, avg_value: 2,
    });
    expect(categoryScores(game)).toEqual({ gameplay: 6, graphics: 5, story: 4, sound: 3, value: 2 });
  });

  it('returns null when there is nothing to go on', () => {
    const game = makeGame({ gameplay_score: 0, graphics_score: 0, story_score: 0, sound_score: 0, value_score: 0 });
    expect(categoryScores(game)).toBeNull();
  });
});

describe('displayScore', () => {
  it('shows the review average when there are reviews', () => {
    expect(displayScore(makeGame({ review_count: 3, avg_rating: 8.333 }))).toEqual({ value: 8.3, estimated: false });
  });

  it('marks seeded scores as estimates', () => {
    expect(displayScore(narrative)).toEqual({ value: 7.1, estimated: true });
  });
});

describe('personalScore (Taste Match)', () => {
  it('ranks the same two games differently for different players', () => {
    const scores = { narrative: categoryScores(narrative)!, spectacle: categoryScores(spectacle)! };
    expect(personalScore(scores.narrative, storyLover)).toBeGreaterThan(personalScore(scores.spectacle, storyLover));
    expect(personalScore(scores.spectacle, graphicsLover)).toBeGreaterThan(personalScore(scores.narrative, graphicsLover));
  });

  it('is a plain average for equal weights', () => {
    expect(personalScore({ gameplay: 10, graphics: 0, story: 5, sound: 5, value: 5 }, EQUAL_TASTE)).toBe(5);
  });

  it('falls back to a plain average if every weight is zero', () => {
    const zero = { gameplay: 0, graphics: 0, story: 0, sound: 0, value: 0 };
    expect(personalScore({ gameplay: 10, graphics: 0, story: 5, sound: 5, value: 5 }, zero)).toBe(5);
  });
});

describe('matchReasons', () => {
  it('names strengths the player cares about and one weakness', () => {
    const reasons = matchReasons(categoryScores(narrative)!, { ...storyLover, graphics: 8 });
    expect(reasons).toEqual([
      { category: 'story', score: 9.5, kind: 'strength' },
      { category: 'graphics', score: 5, kind: 'weakness' },
    ]);
  });

  it('ignores categories the player does not care about', () => {
    const reasons = matchReasons(categoryScores(spectacle)!, storyLover);
    expect(reasons.map((r) => r.category)).not.toContain('graphics');
  });
});

describe('inferTaste', () => {
  it('needs at least three reviews', () => {
    expect(inferTaste([makeReview(), makeReview()])).toEqual({ ok: false, reason: 'too-few-reviews', basedOn: 2 });
  });

  it('learns that story drives this player’s overall score', () => {
    const reviews = [
      makeReview({ rating: 9, story_rating: 9, graphics_rating: 4, gameplay_rating: 6 }),
      makeReview({ rating: 4, story_rating: 3, graphics_rating: 9, gameplay_rating: 6 }),
      makeReview({ rating: 7, story_rating: 7, graphics_rating: 6, gameplay_rating: 6 }),
      makeReview({ rating: 2, story_rating: 2, graphics_rating: 8, gameplay_rating: 6 }),
    ];
    const result = inferTaste(reviews);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.taste.story).toBe(10);
    expect(result.taste.graphics).toBe(0); // negatively correlated: clipped to 0
    expect(result.taste.gameplay).toBe(5); // never varied: neutral
  });

  it('gives up when every overall rating is the same', () => {
    const reviews = [makeReview({ rating: 7 }), makeReview({ rating: 7 }), makeReview({ rating: 7 })];
    expect(inferTaste(reviews)).toMatchObject({ ok: false, reason: 'no-variation' });
  });
});

describe('lists', () => {
  const games = [
    makeGame({ title: 'Popular', review_count: 40, avg_rating: 8.6 }),
    makeGame({ title: 'One perfect review', review_count: 1, avg_rating: 10 }),
    makeGame({ title: 'Gem', review_count: 3, avg_rating: 8.9 }),
    makeGame({ title: 'Meh', review_count: 12, avg_rating: 5.5 }),
    makeGame({ title: 'Unreviewed' }),
  ];

  it('top rated is by raw average and skips unreviewed games', () => {
    expect(topRated(games).map((g) => g.title)).toEqual(['One perfect review', 'Gem', 'Popular', 'Meh']);
  });

  it('trending rewards volume: a steady 8.6 across 40 beats one 10', () => {
    expect(trending(games)[0].title).toBe('Popular');
  });

  it('hidden gems are 8+ with fewer than five reviews', () => {
    expect(hiddenGems(games).map((g) => g.title)).toEqual(['One perfect review', 'Gem']);
  });

  it('the leaderboard pulls small samples towards the site average', () => {
    const board = leaderboard(games);
    expect(board[0].game.title).toBe('Popular');
    expect(board.find((e) => e.game.title === 'One perfect review')!.rank).toBeGreaterThan(1);
    expect(board.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
  });

  it('for-you leaves out games you have reviewed', () => {
    const picks = forYou([narrative, spectacle], storyLover, { exclude: new Set([narrative.id]) });
    expect(picks.map((p) => p.game.title)).toEqual(['Spectacle']);
  });
});

describe('rankForGroup', () => {
  const ana: SquadMemberTaste = { userId: 'ana', username: 'ana', taste: storyLover, platforms: ['PC'] };
  const ben: SquadMemberTaste = { userId: 'ben', username: 'ben', taste: graphicsLover, platforms: ['PlayStation 5'] };
  const crossPlatform = makeGame({ ...spectacle, id: 'x', title: 'Cross', platform: ['PC', 'PlayStation 5'] });
  const pcOnly = makeGame({ ...narrative, id: 'pc', title: 'PC only', platform: ['PC'] });
  const base = { strategy: 'average' as const, sharedPlatformsOnly: false, hidePlayed: false, ratings: new Map() };

  it("scores each member's fit and explains who it suits least", () => {
    const [pick] = rankForGroup([crossPlatform], [ana, ben], base);
    expect(pick.fits.map((f) => f.username)).toEqual(['ana', 'ben']);
    expect(pick.lowest.username).toBe('ana');
  });

  it('can keep to games everyone can play', () => {
    const picks = rankForGroup([crossPlatform, pcOnly], [ana, ben], { ...base, sharedPlatformsOnly: true });
    expect(picks.map((p) => p.game.title)).toEqual(['Cross']);
  });

  it('uses a real rating instead of a prediction when a member has played it', () => {
    const ratings = new Map([['pc', new Map([['ben', 3]])]]);
    const [pick] = rankForGroup([pcOnly], [ana, ben], { ...base, ratings });
    expect(pick.fits.find((f) => f.userId === 'ben')).toMatchObject({ score: 3, source: 'review' });
    expect(pick.playedBy).toEqual(['ben']);
  });

  it('can hide games someone has already played', () => {
    const ratings = new Map([['pc', new Map([['ben', 3]])]]);
    expect(rankForGroup([pcOnly, crossPlatform], [ana, ben], { ...base, ratings, hidePlayed: true })).toHaveLength(1);
  });

  it("'least misery' prefers the game nobody hates over the one with the higher average", () => {
    const loved = makeGame({ id: 'loved', title: 'Loved by one' });
    const fine = makeGame({ id: 'fine', title: 'Fine for all' });
    const ratings = new Map([
      ['loved', new Map([['ana', 10], ['ben', 4]])], // average 7, lowest 4
      ['fine', new Map([['ana', 6.5], ['ben', 6.5]])], // average 6.5, lowest 6.5
    ]);
    const avg = rankForGroup([loved, fine], [ana, ben], { ...base, ratings });
    const fair = rankForGroup([loved, fine], [ana, ben], { ...base, ratings, strategy: 'least-misery' });
    expect(avg[0].game.title).toBe('Loved by one');
    expect(fair[0].game.title).toBe('Fine for all');
  });

  it('treats members without listed platforms as able to play anything', () => {
    expect(playableByAll(pcOnly, [ana, { ...ben, platforms: [] }])).toBe(true);
  });
});

describe('pickWeighted', () => {
  const items = [{ score: 9 }, { score: 7 }, { score: 4 }];

  it('is deterministic for a given random number', () => {
    expect(pickWeighted(items, () => 0)).toBe(items[0]);
    expect(pickWeighted(items, () => 0.999)).toBe(items[2]);
  });

  it('favours higher scores', () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const counts = new Map<number, number>();
    for (let i = 0; i < 5000; i++) {
      const pick = pickWeighted(items, random)!;
      counts.set(pick.score, (counts.get(pick.score) ?? 0) + 1);
    }
    expect(counts.get(9)!).toBeGreaterThan(counts.get(7)! * 3);
    expect(counts.get(7)!).toBeGreaterThan(counts.get(4) ?? 0);
  });

  it('returns null for an empty list', () => {
    expect(pickWeighted([])).toBeNull();
  });
});

describe('compareScores', () => {
  it('calls close categories a tie', () => {
    const duels = compareScores(categoryScores(narrative)!, categoryScores(spectacle)!);
    expect(duels.find((d) => d.category === 'story')!.winner).toBe('a');
    expect(duels.find((d) => d.category === 'graphics')!.winner).toBe('b');
    expect(compareScores({ ...EQUAL_TASTE }, { ...EQUAL_TASTE, story: 5.2 })[2].winner).toBe('tie');
  });
});
