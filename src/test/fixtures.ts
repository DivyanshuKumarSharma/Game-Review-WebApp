import type { GameWithStats, Profile, Review } from '../types';

let seq = 0;

export function makeGame(overrides: Partial<GameWithStats> = {}): GameWithStats {
  seq += 1;
  const title = overrides.title ?? `Game ${seq}`;
  return {
    id: `game-${seq}`,
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title,
    description: 'A game.',
    release_date: '2024-01-01',
    developer: 'Dev',
    publisher: 'Pub',
    image_url: 'https://example.test/cover.jpg',
    genre: 'Action',
    platform: ['PC'],
    gameplay_score: 7,
    graphics_score: 7,
    story_score: 7,
    sound_score: 7,
    value_score: 7,
    rawg_id: null,
    created_at: '2026-01-01T00:00:00Z',
    review_count: 0,
    avg_rating: null,
    rating_stddev: null,
    avg_gameplay: null,
    avg_graphics: null,
    avg_story: null,
    avg_sound: null,
    avg_value: null,
    ...overrides,
  };
}

export function makeReview(overrides: Partial<Review> = {}): Review {
  seq += 1;
  return {
    id: `review-${seq}`,
    game_id: 'game-1',
    user_id: 'user-1',
    user_name: 'player',
    rating: 8,
    title: 'Good',
    content: 'Fun.',
    gameplay_rating: 8,
    graphics_rating: 8,
    story_rating: 8,
    sound_rating: 8,
    value_rating: 8,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: null,
    ...overrides,
  };
}

export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  seq += 1;
  return {
    id: `user-${seq}`,
    username: `player${seq}`,
    role: 'user',
    taste_gameplay: 5,
    taste_graphics: 5,
    taste_story: 5,
    taste_sound: 5,
    taste_value: 5,
    platforms: [],
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}
