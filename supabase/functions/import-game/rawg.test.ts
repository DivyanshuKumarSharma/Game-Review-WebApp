import { describe, expect, it } from 'vitest';
import { BadRequest, corsHeaders, mapRawgDetail, mapSearchResult, parseRequest, seedScore } from './rawg';

describe('parseRequest', () => {
  it('accepts a search and trims the query', () => {
    expect(parseRequest({ action: 'search', query: '  hades ' })).toEqual({ action: 'search', query: 'hades' });
  });

  it.each([
    [null],
    [{}],
    [{ action: 'search', query: 'a' }],
    [{ action: 'search', query: 'x'.repeat(81) }],
    [{ action: 'search', query: 42 }],
    [{ action: 'import', rawgId: -1 }],
    [{ action: 'import', rawgId: 1.5 }],
    [{ action: 'import', rawgId: '12' }],
    [{ action: 'delete', rawgId: 1 }],
  ])('rejects %j', (body) => {
    expect(() => parseRequest(body)).toThrow(BadRequest);
  });

  it('accepts an import by RAWG id', () => {
    expect(parseRequest({ action: 'import', rawgId: 3498 })).toEqual({ action: 'import', rawgId: 3498 });
  });
});

describe('seedScore', () => {
  it('converts RAWG 0–5 ratings to the 0–10 scale', () => {
    expect(seedScore({ rating: 4.47 })).toBe(8.9);
  });

  it('falls back to Metacritic, then to unknown', () => {
    expect(seedScore({ rating: 0, metacritic: 87 })).toBe(8.7);
    expect(seedScore({ rating: null, metacritic: null })).toBe(0);
  });
});

describe('mapRawgDetail', () => {
  const detail = {
    id: 3498,
    name: 'Grand Theft Auto V',
    released: '2013-09-17',
    background_image: 'https://media.rawg.io/media/games/gta.jpg',
    rating: 4.47,
    description_raw: 'Rockstar Games went bigger.',
    platforms: [{ platform: { name: 'PC' } }, { platform: { name: 'PlayStation 5' } }, {}],
    genres: [{ name: 'Action' }, { name: 'Adventure' }],
    developers: [{ name: 'Rockstar North' }],
    publishers: [{ name: 'Rockstar Games' }],
  };

  it('fills real developer, publisher, description and platforms', () => {
    expect(mapRawgDetail(detail)).toMatchObject({
      rawg_id: 3498,
      title: 'Grand Theft Auto V',
      developer: 'Rockstar North',
      publisher: 'Rockstar Games',
      description: 'Rockstar Games went bigger.',
      genre: 'Action',
      platform: ['PC', 'PlayStation 5'],
      release_date: '2013-09-17',
      gameplay_score: 8.9,
    });
  });

  it('drops non-https images and clips long descriptions', () => {
    const row = mapRawgDetail({
      ...detail,
      background_image: 'http://insecure.example/x.jpg',
      description_raw: 'x'.repeat(6000),
    });
    expect(row.image_url).toBe('');
    expect(row.description.length).toBe(5000);
  });

  it('uses the developer as publisher when RAWG has none', () => {
    expect(mapRawgDetail({ ...detail, publishers: [] }).publisher).toBe('Rockstar North');
  });

  it('copes with a sparse record', () => {
    expect(mapRawgDetail({ id: 1 })).toMatchObject({
      title: 'Untitled', developer: 'Unknown', genre: 'Unknown', platform: [], release_date: null, gameplay_score: 0,
    });
  });
});

describe('mapSearchResult', () => {
  it('keeps only what the picker needs', () => {
    expect(mapSearchResult({ id: 7, name: 'Hades', released: 'TBA', platforms: [] })).toEqual({
      rawgId: 7, title: 'Hades', released: null, imageUrl: '', platforms: [],
    });
  });
});

describe('corsHeaders', () => {
  it('echoes allowed origins only', () => {
    const allow = ['https://playsuggest.vercel.app'];
    expect(corsHeaders('https://playsuggest.vercel.app', allow)['Access-Control-Allow-Origin']).toBe(
      'https://playsuggest.vercel.app'
    );
    expect(corsHeaders('https://evil.example', allow)['Access-Control-Allow-Origin']).toBeUndefined();
  });
});
