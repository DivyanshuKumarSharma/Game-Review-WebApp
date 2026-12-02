import { useState } from 'react';
import { createReview, updateReview } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { fieldErrors, reviewSchema, type ReviewInput } from '../lib/validation';
import { CATEGORIES, CATEGORY_LABELS, type Review } from '../types';
import { Button, Field, Notice } from './ui';

const RATING_HINTS: Record<number, string> = {
  1: 'Unplayable', 2: 'Awful', 3: 'Bad', 4: 'Poor', 5: 'Meh',
  6: 'Decent', 7: 'Good', 8: 'Great', 9: 'Amazing', 10: 'All-time favourite',
};

function initialValues(existing?: Review | null): ReviewInput {
  return existing
    ? {
        title: existing.title,
        content: existing.content,
        rating: existing.rating,
        gameplay_rating: existing.gameplay_rating,
        graphics_rating: existing.graphics_rating,
        story_rating: existing.story_rating,
        sound_rating: existing.sound_rating,
        value_rating: existing.value_rating,
      }
    : {
        title: '',
        content: '',
        rating: 7,
        gameplay_rating: 7,
        graphics_rating: 7,
        story_rating: 7,
        sound_rating: 7,
        value_rating: 7,
      };
}

export function ReviewForm({
  gameId,
  userId,
  existing,
  onSaved,
  onCancel,
}: {
  gameId: string;
  userId: string;
  existing?: Review | null;
  onSaved: (review: Review) => void;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<ReviewInput>(() => initialValues(existing));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ReviewInput>(key: K, value: ReviewInput[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = reviewSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = existing
        ? await updateReview(existing.id, parsed.data)
        : await createReview(gameId, userId, parsed.data);
      onSaved(saved);
    } catch (error) {
      setFormError(friendlyError(error, "Couldn't save your review. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5" aria-label={existing ? 'Edit your review' : 'Write a review'}>
      <div className="rounded-2xl border border-ink-700 bg-ink-950/50 p-4">
        <label htmlFor="rating" className="flex items-baseline justify-between">
          <span className="text-sm font-medium text-mist-300">Overall</span>
          <span className="font-display text-3xl font-bold text-lime-400">
            {values.rating}
            <span className="ml-2 text-sm font-medium text-mist-400">{RATING_HINTS[values.rating]}</span>
          </span>
        </label>
        <input
          id="rating"
          type="range"
          min={1}
          max={10}
          value={values.rating}
          onChange={(e) => set('rating', Number(e.target.value))}
          className="mt-2 w-full"
        />
      </div>

      <fieldset className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium text-mist-300">Category scores</legend>
        {CATEGORIES.map((c) => {
          const key = `${c}_rating` as const;
          return (
            <label key={c} htmlFor={key} className="block">
              <span className="flex justify-between text-sm text-mist-400">
                {CATEGORY_LABELS[c]}
                <span className="font-semibold text-mist-100">{values[key]}</span>
              </span>
              <input
                id={key}
                type="range"
                min={1}
                max={10}
                value={values[key]}
                onChange={(e) => set(key, Number(e.target.value))}
                className="w-full"
              />
            </label>
          );
        })}
      </fieldset>

      <Field label="Headline" htmlFor="review-title" error={errors.title}>
        <input
          id="review-title"
          className="input"
          value={values.title}
          maxLength={80}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Sum it up in a few words"
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? 'review-title-error' : undefined}
        />
      </Field>

      <Field
        label="Your thoughts (optional)"
        htmlFor="review-content"
        error={errors.content}
        hint={`${values.content.length}/4000`}
      >
        <textarea
          id="review-content"
          className="input min-h-28"
          value={values.content}
          maxLength={4000}
          onChange={(e) => set('content', e.target.value)}
          placeholder="What did your squad need to know?"
        />
      </Field>

      {formError && <Notice>{formError}</Notice>}

      <div className="flex gap-3">
        <Button type="submit" busy={saving} className="flex-1">
          {existing ? 'Save changes' : 'Post review'}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
