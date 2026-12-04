// A small stand-in for Supabase, for end-to-end tests, Lighthouse runs and
// local UI work without a real project. It implements only what PlaySuggest
// calls: PostgREST-style table reads and writes (select with embeds, eq/in/is
// filters, order, limit, single-row and count responses), the squad RPCs,
// GoTrue email/password auth, and the import-game Edge Function.
//
// Permission rules mirror the real row-level security policies closely enough
// for UI flows. The real policies are tested against Postgres in tests/db.
//
// Run: node e2e/fake-supabase/server.ts   (PORT defaults to 54329)
// POST /__reset restores the seed data between tests.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { RAWG_RESULTS, seed, slugify, type Store } from './seed.ts';

const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54329);
let db: Store = seed();

type Row = Record<string, unknown>;
type User = Store['users'][number];

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const forbidden = (table: string) =>
  new HttpError(403, '42501', `new row violates row-level security policy for table "${table}"`);
const noPermission = (table: string) => new HttpError(403, '42501', `permission denied for table ${table}`);

// --- Auth ----------------------------------------------------------------------

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function tokenFor(user: User) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: randomUUID() };
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.fake-signature`;
}

function authUser(user: User) {
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: '2026-11-01T10:00:00Z',
    confirmed_at: '2026-11-01T10:00:00Z',
    user_metadata: { username: user.profile.username },
    app_metadata: { provider: 'email', providers: ['email'] },
    identities: [{ id: user.id, user_id: user.id, provider: 'email', identity_data: { sub: user.id, email: user.email } }],
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
  };
}

function session(user: User) {
  return {
    access_token: tokenFor(user),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresh:${user.id}`,
    user: authUser(user),
  };
}

function currentUser(req: IncomingMessage): User | null {
  const token = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
  const [, payload] = token.split('.');
  if (!payload) return null;
  try {
    const { sub } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return db.users.find((u) => u.id === sub) ?? null;
  } catch {
    return null;
  }
}

const isMember = (squadId: unknown, userId: string) =>
  db.squad_members.some((m) => m.squad_id === squadId && m.user_id === userId);
const isAdmin = (user: User | null) => user?.profile.role === 'admin';

// --- Tables --------------------------------------------------------------------

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function gamesWithStats(): Row[] {
  return db.games.map((g) => {
    const rs = db.reviews.filter((r) => r.game_id === g.id);
    const avg = (key: keyof (typeof rs)[number]) =>
      rs.length ? round2(rs.reduce((s, r) => s + Number(r[key]), 0) / rs.length) : null;
    const mean = avg('rating');
    const sd =
      rs.length > 1 && mean != null
        ? round2(Math.sqrt(rs.reduce((s, r) => s + (r.rating - mean) ** 2, 0) / (rs.length - 1)))
        : rs.length ? 0 : null;
    const { added_by: _addedBy, ...rest } = g;
    void _addedBy;
    return {
      ...rest,
      review_count: rs.length,
      avg_rating: mean,
      rating_stddev: sd,
      avg_gameplay: avg('gameplay_rating'),
      avg_graphics: avg('graphics_rating'),
      avg_story: avg('story_rating'),
      avg_sound: avg('sound_rating'),
      avg_value: avg('value_rating'),
    };
  });
}

function rows(table: string): Row[] {
  if (table === 'games_with_stats') return gamesWithStats();
  const source = (db as unknown as Record<string, Row[]>)[table];
  if (!source || table === 'users') throw new HttpError(404, '42P01', `relation "public.${table}" does not exist`);
  return source;
}

function visible(table: string, row: Row, user: User | null) {
  if (table === 'squads') return Boolean(user && isMember(row.id, user.id));
  if (table === 'squad_members' || table === 'squad_votes') return Boolean(user && isMember(row.squad_id, user.id));
  return true;
}

const RELATIONS: Record<string, Record<string, { table: string; local: string; foreign: string; one: boolean }>> = {
  reviews: {
    author: { table: 'profiles', local: 'user_id', foreign: 'id', one: true },
    game: { table: 'games', local: 'game_id', foreign: 'id', one: true },
  },
  squad_members: {
    profile: { table: 'profiles', local: 'user_id', foreign: 'id', one: true },
    squad: { table: 'squads', local: 'squad_id', foreign: 'id', one: true },
  },
  squads: { members: { table: 'squad_members', local: 'id', foreign: 'squad_id', one: false } },
};

type SelectNode = { kind: 'star' } | { kind: 'col'; name: string } | { kind: 'count' } | { kind: 'embed'; alias: string; table: string; children: SelectNode[] };

function splitTop(input: string) {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseSelect(select: string): SelectNode[] {
  return splitTop(select).map((part): SelectNode => {
    if (part === '*') return { kind: 'star' };
    if (part === 'count') return { kind: 'count' };
    const embed = part.match(/^(?:(\w+):)?(\w+)\((.*)\)$/);
    if (embed) return { kind: 'embed', alias: embed[1] ?? embed[2], table: embed[2], children: parseSelect(embed[3]) };
    return { kind: 'col', name: part };
  });
}

function project(table: string, row: Row, nodes: SelectNode[], user: User | null): Row {
  const out: Row = {};
  for (const node of nodes) {
    if (node.kind === 'star') Object.assign(out, row);
    else if (node.kind === 'col') out[node.name] = row[node.name];
    else if (node.kind === 'embed') {
      const rel = RELATIONS[table]?.[node.alias];
      if (!rel) throw new HttpError(400, 'PGRST200', `Could not find a relationship for ${node.alias}`);
      const related = rows(rel.table).filter((r) => r[rel.foreign] === row[rel.local] && visible(rel.table, r, user));
      if (node.children.length === 1 && node.children[0].kind === 'count') out[node.alias] = [{ count: related.length }];
      else if (rel.one) out[node.alias] = related[0] ? project(rel.table, related[0], node.children, user) : null;
      else out[node.alias] = related.map((r) => project(rel.table, r, node.children, user));
    }
  }
  return out;
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function unquote(value: string) {
  return value.replace(/^"(.*)"$/, '$1');
}

function matches(row: Row, params: URLSearchParams) {
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue;
    const value = row[key];
    const negate = raw.startsWith('not.');
    const expr = negate ? raw.slice(4) : raw;
    let ok: boolean;
    if (expr.startsWith('eq.')) ok = String(value) === expr.slice(3);
    else if (expr.startsWith('neq.')) ok = String(value) !== expr.slice(4);
    else if (expr.startsWith('in.')) ok = expr.slice(4, -1).split(',').map(unquote).includes(String(value));
    else if (expr === 'is.null') ok = value == null;
    else throw new HttpError(400, 'PGRST100', `Unsupported filter ${key}=${raw}`);
    if (ok === negate) return false;
  }
  return true;
}

function order(list: Row[], spec: string | null) {
  if (!spec) return list;
  const keys = spec.split(',').map((s) => {
    const [col, dir] = s.split('.');
    return { col, desc: dir === 'desc' };
  });
  return [...list].sort((a, b) => {
    for (const { col, desc } of keys) {
      const x = a[col] as string | number;
      const y = b[col] as string | number;
      if (x === y) continue;
      return (x > y ? 1 : -1) * (desc ? -1 : 1);
    }
    return 0;
  });
}

// --- Writes --------------------------------------------------------------------

function requireUser(user: User | null, table: string) {
  if (!user) throw noPermission(table);
  return user;
}

function insertRow(table: string, input: Row, user: User | null): Row {
  const now = new Date().toISOString();
  if (table === 'reviews') {
    const me = requireUser(user, table);
    if ('user_name' in input) throw noPermission(table);
    if (input.user_id !== me.id) throw forbidden(table);
    const title = String(input.title ?? '');
    if (title.length < 2 || title.length > 80) throw new HttpError(400, '23514', 'new row violates check constraint "reviews_title_length"');
    if (db.reviews.some((r) => r.game_id === input.game_id && r.user_id === me.id)) {
      throw new HttpError(409, '23505', 'duplicate key value violates unique constraint "reviews_one_per_user_per_game"');
    }
    const row = { ...(input as object), id: randomUUID(), user_name: me.profile.username, created_at: now, updated_at: null } as Store['reviews'][number];
    db.reviews.push(row);
    return row;
  }
  if (table === 'squad_votes') {
    const me = requireUser(user, table);
    if ('user_id' in input) throw noPermission(table);
    if (!isMember(input.squad_id, me.id)) throw forbidden(table);
    if (db.squad_votes.some((v) => v.squad_id === input.squad_id && v.game_id === input.game_id && v.user_id === me.id)) {
      throw new HttpError(409, '23505', 'duplicate key value violates unique constraint "squad_votes_pkey"');
    }
    const row = { squad_id: String(input.squad_id), game_id: String(input.game_id), user_id: me.id, created_at: now };
    db.squad_votes.push(row);
    return row;
  }
  if (table === 'games') {
    if (!isAdmin(user)) throw forbidden(table);
    let slug = slugify(String(input.title));
    if (db.games.some((g) => g.slug === slug)) slug += `-${randomUUID().slice(0, 6)}`;
    const row = { ...(input as object), id: randomUUID(), slug, rawg_id: null, created_at: now } as unknown as Store['games'][number];
    db.games.push(row);
    return row;
  }
  throw noPermission(table);
}

function canModify(table: string, row: Row, user: User | null, op: 'update' | 'delete'): boolean {
  if (!user) return false;
  const ownsSquad = (squadId: unknown) => db.squads.some((s) => s.id === squadId && s.owner_id === user.id);
  switch (table) {
    case 'profiles':
      return op === 'update' && row.id === user.id;
    case 'reviews':
      return row.user_id === user.id || (op === 'delete' && isAdmin(user));
    case 'squads':
      return row.owner_id === user.id;
    case 'squad_members':
      if (op !== 'delete') return false;
      return row.user_id === user.id ? !ownsSquad(row.squad_id) : ownsSquad(row.squad_id);
    case 'squad_votes':
      return op === 'delete' && (row.user_id === user.id || ownsSquad(row.squad_id));
    default:
      return false;
  }
}

const UPDATABLE: Record<string, string[]> = {
  profiles: ['username', 'taste_gameplay', 'taste_graphics', 'taste_story', 'taste_sound', 'taste_value', 'platforms'],
  reviews: ['title', 'content', 'rating', 'gameplay_rating', 'graphics_rating', 'story_rating', 'sound_rating', 'value_rating'],
  squads: ['name'],
};

function updateRows(table: string, params: URLSearchParams, patch: Row, user: User | null) {
  const allowed = UPDATABLE[table];
  if (!allowed || Object.keys(patch).some((k) => !allowed.includes(k))) throw noPermission(table);
  if (table === 'profiles' && patch.username && db.profiles.some((p) => p.username === patch.username && p.id !== user?.id)) {
    throw new HttpError(409, '23505', 'duplicate key value violates unique constraint "profiles_username_key"');
  }
  const changed: Row[] = [];
  for (const row of rows(table)) {
    if (!matches(row, params) || !canModify(table, row, user, 'update')) continue;
    Object.assign(row, patch);
    if (table === 'reviews') row.updated_at = new Date().toISOString();
    if (table === 'profiles') {
      const owner = db.users.find((u) => u.id === row.id);
      if (owner) owner.profile = row as User['profile'];
      for (const r of db.reviews) if (r.user_id === row.id) r.user_name = String(row.username);
    }
    changed.push(row);
  }
  return changed;
}

function deleteRows(table: string, params: URLSearchParams, user: User | null) {
  const source = rows(table);
  const removed = source.filter((row) => matches(row, params) && canModify(table, row, user, 'delete'));
  const keep = source.filter((row) => !removed.includes(row));
  (db as unknown as Record<string, Row[]>)[table] = keep;
  // Cascades, as the foreign keys do.
  for (const row of removed) {
    if (table === 'squads') {
      db.squad_members = db.squad_members.filter((m) => m.squad_id !== row.id);
      db.squad_votes = db.squad_votes.filter((v) => v.squad_id !== row.id);
    }
    if (table === 'squad_members') {
      db.squad_votes = db.squad_votes.filter((v) => !(v.squad_id === row.squad_id && v.user_id === row.user_id));
    }
  }
  return removed;
}

// --- RPCs and functions ----------------------------------------------------------

const newCode = () => randomUUID().replace(/-/g, '').slice(0, 12);

function rpc(name: string, args: Row, user: User | null): unknown {
  switch (name) {
    case 'squad_preview': {
      const squad = db.squads.find((s) => s.invite_code === String(args.code).trim().toLowerCase());
      return squad ? [{ name: squad.name, member_count: db.squad_members.filter((m) => m.squad_id === squad.id).length }] : [];
    }
    case 'create_squad': {
      if (!user) throw new HttpError(401, '42501', 'permission denied for function create_squad');
      const name = String(args.squad_name ?? '').trim();
      if (name.length < 2 || name.length > 40) throw new HttpError(400, '23514', 'new row violates check constraint "squads_name_length"');
      const squad = { id: randomUUID(), name, invite_code: newCode(), owner_id: user.id, created_at: new Date().toISOString() };
      db.squads.push(squad);
      db.squad_members.push({ squad_id: squad.id, user_id: user.id, joined_at: squad.created_at });
      return squad;
    }
    case 'join_squad': {
      if (!user) throw new HttpError(401, '42501', 'permission denied for function join_squad');
      const squad = db.squads.find((s) => s.invite_code === String(args.code).trim().toLowerCase());
      if (!squad) throw new HttpError(404, 'PT404', 'That invite link is not valid');
      if (!isMember(squad.id, user.id)) {
        db.squad_members.push({ squad_id: squad.id, user_id: user.id, joined_at: new Date().toISOString() });
      }
      return squad.id;
    }
    case 'regenerate_invite_code': {
      const squad = db.squads.find((s) => s.id === args.target_squad && s.owner_id === user?.id);
      if (!squad) throw new HttpError(403, 'PT403', 'Only the squad owner can do that');
      squad.invite_code = newCode();
      return squad.invite_code;
    }
    default:
      throw new HttpError(404, 'PGRST202', `Could not find the function public.${name}`);
  }
}

function importGame(body: Row, user: User | null): { status: number; body: unknown } {
  if (!user) return { status: 401, body: { error: 'Sign in to add games', code: 'PT401' } };
  if (body.action === 'search') {
    const q = String(body.query ?? '').toLowerCase();
    const results = RAWG_RESULTS.filter((r) => r.title.toLowerCase().includes(q)).map((r) => ({
      ...r,
      alreadyAdded: db.games.find((g) => g.rawg_id === r.rawgId)?.slug ?? null,
    }));
    return { status: 200, body: { results } };
  }
  if (body.action === 'import') {
    const existing = db.games.find((g) => g.rawg_id === body.rawgId);
    if (existing) return { status: 200, body: { slug: existing.slug } };
    const found = RAWG_RESULTS.find((r) => r.rawgId === body.rawgId);
    if (!found) return { status: 502, body: { error: "Couldn't reach RAWG right now.", code: 'PT502' } };
    const slug = slugify(found.title);
    db.games.push({
      id: randomUUID(), slug, title: found.title, description: `${found.title}, added from RAWG.`, release_date: found.released,
      developer: 'Supergiant Games', publisher: 'Supergiant Games', image_url: found.imageUrl, genre: 'Action',
      platform: found.platforms, gameplay_score: 9.2, graphics_score: 9.2, story_score: 9.2, sound_score: 9.2, value_score: 9.2,
      rawg_id: found.rawgId, added_by: user.id, created_at: new Date().toISOString(),
    });
    return { status: 201, body: { slug } };
  }
  return { status: 400, body: { error: "action must be 'search' or 'import'", code: 'PT400' } };
}

// --- HTTP ----------------------------------------------------------------------

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString();
  return text ? JSON.parse(text) : undefined;
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';
  const user = currentUser(req);

  if (path === '/__reset' && method === 'POST') {
    db = seed();
    return send(res, 204);
  }
  if (path === '/__health') return send(res, 200, { ok: true });

  // Auth (GoTrue)
  if (path === '/auth/v1/token') {
    const body = (await readJson(req)) as Row;
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const found = db.users.find((u) => u.email === String(body.email).toLowerCase() && u.password === body.password);
      if (!found) return send(res, 400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return send(res, 200, session(found));
    }
    if (grant === 'refresh_token') {
      const found = db.users.find((u) => `refresh:${u.id}` === body.refresh_token);
      if (!found) return send(res, 400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      return send(res, 200, session(found));
    }
  }
  if (path === '/auth/v1/signup' && method === 'POST') {
    const body = (await readJson(req)) as { email: string; password: string; data?: { username?: string } };
    const email = body.email.toLowerCase();
    if (db.users.some((u) => u.email === email)) return send(res, 422, { code: 'user_already_exists', msg: 'User already registered' });
    const id = randomUUID();
    const wanted = (body.data?.username ?? '').toLowerCase();
    const username = /^[a-z0-9_]{3,20}$/.test(wanted) && !db.profiles.some((p) => p.username === wanted) ? wanted : `player_${id.slice(0, 8)}`;
    const user = {
      id, email, password: body.password,
      profile: {
        id, username, role: 'user' as 'user' | 'admin', taste_gameplay: 5, taste_graphics: 5, taste_story: 5, taste_sound: 5,
        taste_value: 5, platforms: [] as string[], created_at: new Date().toISOString(),
      },
    };
    db.users.push(user);
    db.profiles.push(user.profile);
    return send(res, 200, session(user));
  }
  if (path === '/auth/v1/user' && method === 'GET') {
    return user ? send(res, 200, authUser(user)) : send(res, 401, { code: 'bad_jwt', msg: 'invalid JWT' });
  }
  if (path === '/auth/v1/logout') return send(res, 204);
  if (path === '/auth/v1/recover') return send(res, 200, {});

  // Edge Function
  if (path === '/functions/v1/import-game' && method === 'POST') {
    const result = importGame(((await readJson(req)) ?? {}) as Row, user);
    return send(res, result.status, result.body);
  }

  // RPC
  const rpcMatch = path.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (rpcMatch && method === 'POST') {
    return send(res, 200, rpc(rpcMatch[1], ((await readJson(req)) ?? {}) as Row, user));
  }

  // Tables
  const tableMatch = path.match(/^\/rest\/v1\/(\w+)$/);
  if (tableMatch) {
    const table = tableMatch[1];
    const params = url.searchParams;
    const select = parseSelect(params.get('select') ?? '*');
    const wantsObject = req.headers.accept === 'application/vnd.pgrst.object+json';
    const prefer = String(req.headers.prefer ?? '');
    const respond = (list: Row[], status = 200) => {
      const projected = list.map((r) => project(table, r, select, user));
      if (wantsObject) {
        if (projected.length !== 1) {
          return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${projected.length} rows`, hint: null });
        }
        return send(res, status, projected[0]);
      }
      return send(res, status, projected);
    };

    if (method === 'GET' || method === 'HEAD') {
      let list = rows(table).filter((r) => visible(table, r, user) && matches(r, params));
      list = order(list, params.get('order'));
      const limit = params.get('limit');
      const offset = Number(params.get('offset') ?? 0);
      const total = list.length;
      list = list.slice(offset, limit ? offset + Number(limit) : undefined);
      const range = { 'Content-Range': `${offset}-${offset + Math.max(list.length - 1, 0)}/${prefer.includes('count=') ? total : '*'}` };
      if (method === 'HEAD') return send(res, 200, undefined, range);
      const projected = list.map((r) => project(table, r, select, user));
      if (wantsObject) return respond(list);
      return send(res, 200, projected, range);
    }

    const representation = prefer.includes('return=representation');
    if (method === 'POST') {
      const body = await readJson(req);
      const inputs = (Array.isArray(body) ? body : [body]) as Row[];
      const created = inputs.map((input) => insertRow(table, input, user));
      return representation ? respond(created, 201) : send(res, 201);
    }
    if (method === 'PATCH') {
      const changed = updateRows(table, params, (await readJson(req)) as Row, user);
      return representation ? respond(changed) : send(res, 204);
    }
    if (method === 'DELETE') {
      const removed = deleteRows(table, params, user);
      return representation ? respond(removed) : send(res, 204);
    }
  }

  send(res, 404, { message: `Fake Supabase has no route for ${method} ${path}` });
}

const server = createServer((req, res) => {
  const origin = req.headers.origin ?? '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
      'Access-Control-Max-Age': '600',
    });
    return res.end();
  }
  handle(req, res).catch((error: unknown) => {
    if (error instanceof HttpError) {
      return send(res, error.status, { code: error.code, message: error.message, details: null, hint: null });
    }
    console.error(error);
    send(res, 500, { code: 'XX000', message: String(error) });
  });
});

// Realtime isn't implemented: refuse websocket upgrades so the client backs off.
server.on('upgrade', (_req, socket) => socket.destroy());

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Fake Supabase listening on http://127.0.0.1:${PORT}`);
});
