// Seed data for the fake Supabase server: a small catalogue (covers from RAWG),
// three test players with different tastes, some reviews and one squad.
// Test-only accounts; the password is a fixture, not a real credential.

export const TEST_PASSWORD = 'correct-horse-42';

type Scores = [gameplay: number, graphics: number, story: number, sound: number, value: number];

const media = (path: string) => `https://media.rawg.io/media/games/${path}`;

const CATALOGUE: [title: string, genre: string, developer: string, platforms: string[], image: string, released: string, scores: Scores][] = [
  ['Red Dead Redemption 2', 'Action', 'Rockstar Games', ['PC', 'PlayStation 4', 'Xbox One'], media('511/5118aff5091cb3efec399c808f8c598f.jpg'), '2018-10-26', [8.6, 9.8, 9.6, 9.3, 8.4]],
  ['Destiny 2', 'Shooter', 'Bungie', ['PC', 'PlayStation 5', 'Xbox Series S/X'], media('34b/34b1f1850a1c06fd971bc6ab3ac0ce0e.jpg'), '2017-09-06', [8.4, 8.6, 5.2, 8.1, 7.0]],
  ['Prey', 'Action', 'Arkane Studios', ['PC', 'PlayStation 4', 'Xbox One'], media('e6d/e6de699bd788497f4b52e2f41f9698f2.jpg'), '2017-05-05', [8.5, 7.9, 8.6, 8.0, 8.4]],
  ['Little Nightmares', 'Adventure', 'Tarsier Studios', ['PC', 'Nintendo Switch', 'PlayStation 4'], media('8a0/8a02f84a5916ede2f923b88d5f8217ba.jpg'), '2017-04-27', [7.2, 8.6, 7.8, 8.8, 7.0]],
  ['Horizon Zero Dawn', 'Action', 'Guerrilla Games', ['PC', 'PlayStation 4'], media('b7d/b7d3f1715fa8381a4e780173a197a615.jpg'), '2017-02-28', [8.5, 9.5, 8.7, 8.4, 8.6]],
  ['Terraria', 'Adventure', 'Re-Logic', ['PC', 'Nintendo Switch', 'PlayStation 4', 'Xbox One'], media('f46/f466571d536f2e3ea9e815ad17177501.jpg'), '2011-05-16', [9.0, 6.5, 4.5, 7.5, 9.8]],
  ['Stardew Valley', 'RPG', 'ConcernedApe', ['PC', 'Nintendo Switch', 'PlayStation 4', 'Xbox One'], media('713/713269608dc8f2f40f5a670a14b2de94.jpg'), '2016-02-25', [8.8, 7.0, 7.4, 8.6, 9.9]],
  ['Warframe', 'Action', 'Digital Extremes', ['PC', 'PlayStation 5', 'Xbox Series S/X', 'Nintendo Switch'], media('f87/f87457e8347484033cb34cde6101d08d.jpg'), '2013-03-25', [8.0, 7.6, 5.6, 7.2, 9.0]],
  ['Borderlands 2', 'Shooter', 'Gearbox Software', ['PC', 'Xbox 360'], media('49c/49c3dfa4ce2f6f140cc4825868e858cb.jpg'), '2012-09-18', [8.6, 7.4, 7.6, 7.8, 8.8]],
  ['Dishonored 2', 'Action', 'Arkane Studios', ['PC', 'PlayStation 4', 'Xbox One'], media('f6b/f6bed028b02369d4cab548f4f9337e81.jpg'), '2016-11-10', [9.0, 8.6, 7.8, 8.2, 8.0]],
  ['Limbo', 'Puzzle', 'Playdead', ['PC', 'Nintendo Switch', 'PlayStation 4', 'Xbox One'], media('942/9424d6bb763dc38d9378b488603c87fa.jpg'), '2010-07-21', [7.8, 8.4, 7.0, 8.6, 7.6]],
  ['DOOM (2016)', 'Shooter', 'id Software', ['PC', 'PlayStation 4', 'Nintendo Switch', 'Xbox One'], media('587/587588c64afbff80e6f444eb2e46f9da.jpg'), '2016-05-12', [9.8, 9.0, 5.0, 9.6, 8.2]],
  ['Uncharted 4: A Thief’s End', 'Action', 'Naughty Dog', ['PlayStation 4', 'PlayStation 5'], media('709/709bf81f874ce5d25d625b37b014cb63.jpg'), '2016-05-10', [8.6, 9.6, 9.4, 8.8, 8.0]],
  ['Dark Souls III', 'RPG', 'FromSoftware', ['PC', 'PlayStation 4', 'Xbox One'], media('da1/da1b267764d77221f07a4386b6548e5a.jpg'), '2016-04-11', [9.4, 8.4, 7.2, 8.8, 8.6]],
];

const slugify = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'game';

export const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function seed() {
  const now = Date.parse('2026-11-20T12:00:00Z');
  const games = CATALOGUE.map(([title, genre, developer, platform, image_url, release_date, s], i) => ({
    id: uuid('10000000', i + 1),
    slug: slugify(title),
    title,
    description: `${title} by ${developer}.`,
    release_date,
    developer,
    publisher: developer,
    image_url,
    genre,
    platform,
    gameplay_score: s[0],
    graphics_score: s[1],
    story_score: s[2],
    sound_score: s[3],
    value_score: s[4],
    rawg_id: (1000 + i) as number | null,
    added_by: null as string | null,
    created_at: new Date(now - (CATALOGUE.length - i) * 3_600_000).toISOString(),
  }));

  const player = (
    n: number,
    username: string,
    taste: Scores,
    platforms: string[]
  ) => ({
    id: uuid('20000000', n),
    email: `${username}@example.test`,
    password: TEST_PASSWORD,
    profile: {
      id: uuid('20000000', n),
      username,
      role: 'user' as 'user' | 'admin',
      taste_gameplay: taste[0],
      taste_graphics: taste[1],
      taste_story: taste[2],
      taste_sound: taste[3],
      taste_value: taste[4],
      platforms,
      created_at: '2026-11-01T10:00:00Z',
    },
  });

  const users = [
    player(1, 'ana', [6, 6, 9, 5, 4], ['PC', 'PlayStation 5']),
    player(2, 'ben', [10, 7, 2, 6, 7], ['PC', 'Xbox One']),
    player(3, 'cleo', [7, 3, 6, 4, 9], ['PC', 'Nintendo Switch']),
  ];
  users[0].profile.role = 'admin';

  const game = (slug: string) => games.find((g) => g.slug === slug)!.id;
  let reviewN = 0;
  const review = (
    userIndex: number | null,
    slug: string,
    rating: number,
    title: string,
    s: Scores,
    daysAgo: number
  ) => {
    reviewN += 1;
    const u = userIndex == null ? null : users[userIndex];
    return {
      id: uuid('30000000', reviewN),
      game_id: game(slug),
      user_id: u?.id ?? null,
      user_name: u?.profile.username ?? 'guest',
      rating,
      title,
      content: '',
      gameplay_rating: s[0],
      graphics_rating: s[1],
      story_rating: s[2],
      sound_rating: s[3],
      value_rating: s[4],
      created_at: new Date(now - daysAgo * 86_400_000).toISOString(),
      updated_at: null as string | null,
    };
  };

  const reviews = [
    review(0, 'red-dead-redemption-2', 10, 'A western masterpiece', [9, 10, 10, 10, 8], 9),
    review(0, 'uncharted-4-a-thief-s-end', 9, 'Gorgeous and heartfelt', [8, 10, 10, 9, 7], 7),
    review(0, 'stardew-valley', 8, 'Cosy forever', [8, 6, 7, 9, 10], 5),
    review(1, 'doom-2016', 10, 'Pure speed', [10, 9, 4, 10, 8], 8),
    review(1, 'destiny-2', 7, 'Great gunplay, thin story', [9, 8, 3, 8, 6], 6),
    review(1, 'borderlands-2', 8, 'Loot loot loot', [9, 7, 6, 7, 9], 4),
    review(1, 'red-dead-redemption-2', 7, 'Slow for me', [6, 10, 9, 9, 7], 3),
    review(2, 'stardew-valley', 10, 'Best value ever', [9, 7, 7, 8, 10], 6),
    review(2, 'terraria', 9, 'Endless', [9, 6, 4, 7, 10], 4),
    review(2, 'limbo', 7, 'Short but striking', [7, 8, 6, 8, 6], 2),
    review(2, 'doom-2016', 6, 'Too intense', [8, 8, 4, 8, 6], 1),
    review(null, 'dark-souls-iii', 9, 'Hard but fair', [10, 8, 7, 9, 9], 30),
  ];

  const squads = [
    {
      id: uuid('40000000', 1),
      name: 'Friday Crew',
      invite_code: 'a1b2c3d4e5f6',
      owner_id: users[0].id,
      created_at: '2026-11-10T19:00:00Z',
    },
  ];
  const squad_members = [
    { squad_id: squads[0].id, user_id: users[0].id, joined_at: '2026-11-10T19:00:00Z' },
    { squad_id: squads[0].id, user_id: users[1].id, joined_at: '2026-11-10T19:05:00Z' },
  ];

  return {
    games,
    reviews,
    users,
    profiles: users.map((u) => u.profile),
    squads,
    squad_members,
    squad_votes: [] as { squad_id: string; game_id: string; user_id: string; created_at: string }[],
  };
}

export type Store = ReturnType<typeof seed>;

/** Search results the fake import-game function returns. */
export const RAWG_RESULTS = [
  { rawgId: 9001, title: 'Hades', released: '2020-09-17', imageUrl: media('1f5/1f5ddf7199f2778ff83663b93b5cb330.jpg'), platforms: ['PC', 'Nintendo Switch'] },
  { rawgId: 9002, title: 'Hades II', released: '2024-05-06', imageUrl: '', platforms: ['PC'] },
  { rawgId: 9003, title: 'Celeste', released: '2018-01-25', imageUrl: '', platforms: ['PC', 'Nintendo Switch', 'PlayStation 4'] },
];

export { slugify };
