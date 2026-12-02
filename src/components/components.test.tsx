import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { makeGame } from '../test/fixtures';

vi.mock('../lib/api', () => ({
  createReview: vi.fn(async (_gameId: string, _userId: string, input: object) => ({ id: 'new', ...input })),
  updateReview: vi.fn(),
}));

const { ReviewForm } = await import('./ReviewForm');
const { GameCard } = await import('./GameCard');
const { RadarChart } = await import('./RadarChart');
const api = await import('../lib/api');

describe('ReviewForm', () => {
  it('shows validation errors without calling the server', async () => {
    const onSaved = vi.fn();
    render(<ReviewForm gameId="g1" userId="u1" onSaved={onSaved} />);
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give your review a title');
    expect(api.createReview).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('submits trimmed, validated values', async () => {
    const onSaved = vi.fn();
    render(<ReviewForm gameId="g1" userId="u1" onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText('Headline'), '  Brilliant  ');
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
    expect(api.createReview).toHaveBeenCalledWith('g1', 'u1', expect.objectContaining({ title: 'Brilliant', rating: 7 }));
    expect(onSaved).toHaveBeenCalled();
  });
});

describe('GameCard', () => {
  it('links to the game by slug and shows the Taste Match pill when given one', () => {
    const game = makeGame({ title: 'Hades', slug: 'hades', review_count: 3, avg_rating: 9.1 });
    render(
      <MemoryRouter>
        <GameCard game={game} personal={8.6} />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Hades' })).toHaveAttribute('href', '/games/hades');
    expect(screen.getByText('8.6 for you')).toBeInTheDocument();
    expect(screen.getByLabelText('9.1 out of 10 from 3 reviews')).toBeInTheDocument();
  });

  it('marks seeded scores as estimates', () => {
    render(
      <MemoryRouter>
        <GameCard game={makeGame({ title: 'New', slug: 'new' })} />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Estimated 7.0 out of 10 from RAWG/)).toBeInTheDocument();
  });
});

describe('RadarChart', () => {
  it('describes every score in its accessible name', () => {
    render(
      <RadarChart
        title="Hades scores"
        series={[{ label: 'Community', colour: '#fff', scores: { gameplay: 9, graphics: 8, story: 7, sound: 10, value: 9 } }]}
      />
    );
    expect(screen.getByRole('img', { name: /Hades scores\. Community: Gameplay 9\.0, Graphics 8\.0, Story 7\.0, Sound 10\.0, Value 9\.0/ })).toBeInTheDocument();
  });
});
