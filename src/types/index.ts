export const CATEGORIES = ['gameplay', 'graphics', 'story', 'sound', 'value'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  gameplay: 'Gameplay',
  graphics: 'Graphics',
  story: 'Story',
  sound: 'Sound',
  value: 'Value',
};

/** A score (0–10) for each review category. */
export type CategoryScores = Record<Category, number>;

/** How much a player cares about each category, 0–10. */
export type Taste = Record<Category, number>;

export interface Game {
  id: string;
  slug: string;
  title: string;
  description: string;
  release_date: string | null;
  developer: string;
  publisher: string;
  image_url: string;
  genre: string;
  platform: string[];
  gameplay_score: number;
  graphics_score: number;
  story_score: number;
  sound_score: number;
  value_score: number;
  rawg_id: number | null;
  created_at: string;
}

/** A row of the games_with_stats view: a game plus aggregates computed in SQL. */
export interface GameWithStats extends Game {
  review_count: number;
  avg_rating: number | null;
  rating_stddev: number | null;
  avg_gameplay: number | null;
  avg_graphics: number | null;
  avg_story: number | null;
  avg_sound: number | null;
  avg_value: number | null;
}

export interface Review {
  id: string;
  game_id: string;
  user_id: string | null;
  user_name: string;
  rating: number;
  title: string;
  content: string;
  gameplay_rating: number;
  graphics_rating: number;
  story_rating: number;
  sound_rating: number;
  value_rating: number;
  created_at: string;
  updated_at: string | null;
}

export interface ReviewWithGame extends Review {
  game: Pick<Game, 'id' | 'slug' | 'title' | 'image_url'> | null;
}

export interface Profile {
  id: string;
  username: string;
  role: 'user' | 'admin';
  taste_gameplay: number;
  taste_graphics: number;
  taste_story: number;
  taste_sound: number;
  taste_value: number;
  platforms: string[];
  created_at: string;
}

export interface Squad {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  created_at: string;
}

export interface SquadMember {
  squad_id: string;
  user_id: string;
  joined_at: string;
  profile: Profile;
}

export interface SquadVote {
  squad_id: string;
  game_id: string;
  user_id: string;
  created_at: string;
}

export function tasteOf(profile: Profile): Taste {
  return {
    gameplay: profile.taste_gameplay,
    graphics: profile.taste_graphics,
    story: profile.taste_story,
    sound: profile.taste_sound,
    value: profile.taste_value,
  };
}

export function reviewScores(review: Review): CategoryScores {
  return {
    gameplay: review.gameplay_rating,
    graphics: review.graphics_rating,
    story: review.story_rating,
    sound: review.sound_rating,
    value: review.value_rating,
  };
}
