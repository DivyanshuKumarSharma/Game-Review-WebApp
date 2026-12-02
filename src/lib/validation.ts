import { z } from 'zod';

// These mirror the database constraints, so most mistakes are caught in the
// form with a helpful message instead of coming back as a Postgres error. The
// database still enforces every rule: this is for the user, not for security.

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, '3–20 characters: letters, numbers and underscores');

export const signUpSchema = z.object({
  username: usernameSchema,
  email: z.email('Enter a valid email address').trim(),
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .max(72, 'Use at most 72 characters'),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: z.email('Enter a valid email address').trim(),
  password: z.string().min(1, 'Enter your password'),
});
export type SignInInput = z.infer<typeof signInSchema>;

const rating = z.number().int().min(1).max(10);

export const reviewSchema = z.object({
  title: z.string().trim().min(2, 'Give your review a title').max(80, 'Keep the title under 80 characters'),
  content: z.string().trim().max(4000, 'Keep the review under 4,000 characters'),
  rating,
  gameplay_rating: rating,
  graphics_rating: rating,
  story_rating: rating,
  sound_rating: rating,
  value_rating: rating,
});
export type ReviewInput = z.infer<typeof reviewSchema>;

const weight = z.number().int().min(0).max(10);

export const profileSchema = z
  .object({
    username: usernameSchema,
    taste_gameplay: weight,
    taste_graphics: weight,
    taste_story: weight,
    taste_sound: weight,
    taste_value: weight,
    platforms: z.array(z.string().trim().min(1).max(40)).max(20, 'Pick at most 20 platforms'),
  })
  .refine(
    (p) => p.taste_gameplay + p.taste_graphics + p.taste_story + p.taste_sound + p.taste_value > 0,
    { message: 'Care about at least one thing', path: ['taste_gameplay'] }
  );
export type ProfileInput = z.infer<typeof profileSchema>;

export const squadNameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters')
  .max(40, 'Use at most 40 characters');

export const inviteCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[0-9a-f]{12}$/, 'That invite code is not valid');

const score = z.number().min(0).max(10);

export const gameSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(120),
  description: z.string().trim().max(5000),
  developer: z.string().trim().min(1, 'Enter a developer').max(120),
  publisher: z.string().trim().min(1, 'Enter a publisher').max(120),
  genre: z.string().trim().min(1, 'Enter a genre').max(60),
  platform: z.array(z.string().trim().min(1).max(40)).min(1, 'Add at least one platform').max(20),
  image_url: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'Use an https:// image URL' })]),
  release_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  gameplay_score: score,
  graphics_score: score,
  story_score: score,
  sound_score: score,
  value_score: score,
});
export type GameInput = z.infer<typeof gameSchema>;

/** Field name → first error message, for showing errors next to inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
