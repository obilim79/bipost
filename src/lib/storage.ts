import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Redis } from "@upstash/redis";
import IoRedis from "ioredis";
import { Pool } from "pg";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getAdminCredentials,
  hashPassword,
  normalizeUsername,
  timingSafeStringEqual,
  verifyPassword,
} from "./auth";
import {
  createSeedChat,
  createSeedDms,
  createSeedPosts,
  extractHashtags,
  formatClockTR,
  normalizeHandle,
  sanitizeExternalUrl,
  sanitizeImageSrc,
} from "./seed";
import type {
  AuthSession,
  BandColorId,
  ChatMessage,
  DirectMessage,
  HashtagCount,
  Post,
  PostComment,
  PostFile,
  StoredPost,
  StoredUser,
} from "./types";

export type StorageMode =
  | "supabase-postgres"
  | "supabase-rest"
  | "postgres"
  | "upstash-redis"
  | "redis-tcp"
  | "local-json"
  | "ephemeral-serverless";

type CollectionKey =
  | "seeded"
  | "posts"
  | "votes"
  | "chat"
  | "dms"
  | "users"
  | "presence";

type VotesMap = Record<string, Record<string, -1 | 1>>;
type PresenceMap = Record<string, number>;

interface LocalState {
  seeded: boolean;
  posts: StoredPost[];
  votes: VotesMap;
  chat: ChatMessage[];
  dms: DirectMessage[];
  users: StoredUser[];
  presence: PresenceMap;
}

const REDIS_PREFIX = "bipost:v2:";

const VALID_COLORS = new Set<BandColorId>([
  "indigo",
  "rose",
  "emerald",
  "amber",
  "sky",
  "violet",
]);

const CHAT_COLORS = [
  "text-indigo-600",
  "text-rose-600",
  "text-emerald-600",
  "text-amber-600",
  "text-sky-600",
  "text-violet-600",
];

/* ==================== BACKEND DETECTION ==================== */

function findEnvBySuffix(suffixes: string[]): string | null {
  for (const exact of suffixes) {
    const val = process.env[exact]?.trim();
    if (val) return val;
  }
  const entries = Object.entries(process.env);
  for (const suffix of suffixes) {
    const match = entries.find(
      ([k, v]) => k.endsWith(`_${suffix}`) && Boolean(v?.trim())
    );
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function getPostgresUrl(): string | null {
  return findEnvBySuffix([
    "POSTGRES_URL_NON_POOLING",
    "POSTGRES_URL",
    "POSTGRES_PRISMA_URL",
    "DATABASE_URL",
    "NEON_DATABASE_URL",
  ]);
}

function getSupabaseRestCredentials(): { url: string; key: string } | null {
  const url = findEnvBySuffix(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]);
  const key = findEnvBySuffix([
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
  ]);
  if (!url || !key) return null;
  return { url, key };
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url = findEnvBySuffix([
    "UPSTASH_REDIS_REST_URL",
    "KV_REST_API_URL",
    "REDIS_REST_API_URL",
  ]);
  const token = findEnvBySuffix([
    "UPSTASH_REDIS_REST_TOKEN",
    "KV_REST_API_TOKEN",
    "REDIS_REST_API_TOKEN",
  ]);
  if (!url || !token) return null;
  return { url, token };
}

function getTcpRedisUrl(): string | null {
  const url = findEnvBySuffix(["REDIS_URL", "KV_URL"]);
  if (!url) return null;
  if (url.startsWith("redis://") || url.startsWith("rediss://")) {
    return url;
  }
  return null;
}

function isSupabasePostgresUrl(url: string): boolean {
  return (
    url.includes("supabase.co") ||
    url.includes("supabase.com") ||
    Boolean(findEnvBySuffix(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]))
  );
}

/**
 * Strip sslmode/supa/pgbouncer query params so node-postgres does not override
 * ssl: { rejectUnauthorized: false } on Supabase Supavisor/PgBouncer URLs.
 */
function sanitizePgConnectionString(rawUrl: string): {
  connectionString: string;
  isLocal: boolean;
} {
  try {
    const parsed = new URL(rawUrl);
    const isLocal =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("supa");
    parsed.searchParams.delete("pgbouncer");
    return { connectionString: parsed.toString(), isLocal };
  } catch {
    return {
      connectionString: rawUrl,
      isLocal: rawUrl.includes("localhost") || rawUrl.includes("127.0.0.1"),
    };
  }
}

export function getStorageMode(): StorageMode {
  const pgUrl = getPostgresUrl();
  if (pgUrl) {
    return isSupabasePostgresUrl(pgUrl) ? "supabase-postgres" : "postgres";
  }
  if (getSupabaseRestCredentials()) return "supabase-rest";
  if (getRedisCredentials()) return "upstash-redis";
  if (getTcpRedisUrl()) return "redis-tcp";
  if (process.env.VERCEL) return "ephemeral-serverless";
  return "local-json";
}

const globalForDb = globalThis as unknown as {
  __bipostPgPool?: Pool;
  __bipostPgReady?: Promise<void>;
  __bipostSupabase?: SupabaseClient;
  __bipostRedis?: Redis;
  __bipostTcpRedis?: IoRedis;
  __bipostSeeded?: Promise<void>;
  __bipostLocalState?: LocalState;
  __bipostLocalLock?: Promise<void>;
};

function getPgPool(): Pool | null {
  const rawUrl = getPostgresUrl();
  if (!rawUrl) return null;
  if (!globalForDb.__bipostPgPool) {
    const { connectionString, isLocal } = sanitizePgConnectionString(rawUrl);
    globalForDb.__bipostPgPool = new Pool({
      connectionString,
      max: 4,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }
  return globalForDb.__bipostPgPool;
}

function getSupabaseRest(): SupabaseClient | null {
  if (getPostgresUrl()) return null;
  const creds = getSupabaseRestCredentials();
  if (!creds) return null;
  if (!globalForDb.__bipostSupabase) {
    globalForDb.__bipostSupabase = createClient(creds.url, creds.key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalForDb.__bipostSupabase;
}

function getRedis(): Redis | null {
  if (getPostgresUrl() || getSupabaseRestCredentials()) return null;
  const creds = getRedisCredentials();
  if (!creds) return null;
  if (!globalForDb.__bipostRedis) {
    globalForDb.__bipostRedis = new Redis(creds);
  }
  return globalForDb.__bipostRedis;
}

function getTcpRedis(): IoRedis | null {
  if (getPostgresUrl() || getSupabaseRestCredentials() || getRedisCredentials()) {
    return null;
  }
  const url = getTcpRedisUrl();
  if (!url) return null;
  if (!globalForDb.__bipostTcpRedis) {
    globalForDb.__bipostTcpRedis = new IoRedis(url, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: false,
      connectTimeout: 8_000,
      tls: url.startsWith("rediss://")
        ? { rejectUnauthorized: false }
        : undefined,
    });
  }
  return globalForDb.__bipostTcpRedis;
}

async function ensurePgTable(pool: Pool): Promise<void> {
  if (!globalForDb.__bipostPgReady) {
    globalForDb.__bipostPgReady = (async () => {
      // Run single-statement queries separately for full Supavisor/PgBouncer compatibility
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.bipost_kv (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      try {
        await pool.query(
          `ALTER TABLE public.bipost_kv ENABLE ROW LEVEL SECURITY`
        );
      } catch {
        // Non-fatal if role already enforces access control
      }
    })().catch((err) => {
      globalForDb.__bipostPgReady = undefined;
      throw err;
    });
  }
  await globalForDb.__bipostPgReady;
}

export async function checkStorageHealth(): Promise<{
  storage: StorageMode;
  connected: boolean;
  error?: string;
}> {
  const storage = getStorageMode();
  try {
    const pool = getPgPool();
    if (pool) {
      await ensurePgTable(pool);
      await pool.query("SELECT 1");
      return { storage, connected: true };
    }
    const sb = getSupabaseRest();
    if (sb) {
      const { error } = await sb.from("bipost_kv").select("key").limit(1);
      if (error) {
        return {
          storage,
          connected: false,
          error: `Supabase tablo hatası (${error.message}). Lütfen supabase/schema.sql dosyasını SQL Editor'de çalıştırın.`,
        };
      }
      return { storage, connected: true };
    }
    const redis = getRedis();
    if (redis) {
      await redis.ping();
      return { storage, connected: true };
    }
    const tcpRedis = getTcpRedis();
    if (tcpRedis) {
      await tcpRedis.ping();
      return { storage, connected: true };
    }
    return {
      storage,
      connected: storage === "local-json",
      error:
        storage === "ephemeral-serverless"
          ? "Vercel üzerinde ortak veritabanı bağlı değil (Upstash Redis / Redis / Supabase ekleyin)."
          : undefined,
    };
  } catch (err) {
    return {
      storage,
      connected: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/* ==================== LOCAL FILE MUTEX ==================== */

function getLocalFilePath(): string {
  if (process.env.VERCEL) {
    return "/tmp/bipost-v2.json";
  }
  return path.join(process.cwd(), ".data", "bipost-v2.json");
}

function createInitialLocalState(): LocalState {
  return {
    seeded: true,
    posts: createSeedPosts(),
    votes: {},
    chat: createSeedChat(),
    dms: createSeedDms(),
    users: [],
    presence: {},
  };
}

async function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = globalForDb.__bipostLocalLock ?? Promise.resolve();
  let release!: () => void;
  globalForDb.__bipostLocalLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function readLocalState(): Promise<LocalState> {
  if (globalForDb.__bipostLocalState) {
    return globalForDb.__bipostLocalState;
  }
  const filePath = getLocalFilePath();
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    if (parsed && parsed.seeded) {
      globalForDb.__bipostLocalState = {
        seeded: true,
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        votes: parsed.votes ?? {},
        chat: Array.isArray(parsed.chat) ? parsed.chat : [],
        dms: Array.isArray(parsed.dms) ? parsed.dms : [],
        users: Array.isArray(parsed.users) ? parsed.users : [],
        presence: parsed.presence ?? {},
      };
      return globalForDb.__bipostLocalState;
    }
  } catch {
    // First boot
  }
  const initial = createInitialLocalState();
  globalForDb.__bipostLocalState = initial;
  await writeLocalState(initial);
  return initial;
}

async function writeLocalState(state: LocalState): Promise<void> {
  globalForDb.__bipostLocalState = state;
  const filePath = getLocalFilePath();
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(state, null, 2), "utf-8");
  } catch (err) {
    console.error("[bipost] Local JSON write error:", err);
  }
}

/* ==================== ATOMIC COLLECTION PRIMITIVES ==================== */

async function ensureSeeded(): Promise<void> {
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable(pool);
    if (!globalForDb.__bipostSeeded) {
      globalForDb.__bipostSeeded = (async () => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const now = Date.now();
          const res = await client.query(
            `INSERT INTO public.bipost_kv (key, value, updated_at)
             VALUES ('seeded', 'true'::jsonb, $1)
             ON CONFLICT (key) DO NOTHING
             RETURNING key`,
            [now]
          );
          if (res.rowCount && res.rowCount > 0) {
            const seeds: Array<[CollectionKey, unknown]> = [
              ["posts", createSeedPosts()],
              ["votes", {}],
              ["chat", createSeedChat()],
              ["dms", createSeedDms()],
              ["users", []],
              ["presence", {}],
            ];
            for (const [k, v] of seeds) {
              await client.query(
                `INSERT INTO public.bipost_kv (key, value, updated_at)
                 VALUES ($1, $2::jsonb, $3)
                 ON CONFLICT (key) DO NOTHING`,
                [k, JSON.stringify(v), now]
              );
            }
          }
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK");
          globalForDb.__bipostSeeded = undefined;
          throw err;
        } finally {
          client.release();
        }
      })();
    }
    await globalForDb.__bipostSeeded;
    return;
  }

  const sb = getSupabaseRest();
  if (sb) {
    if (!globalForDb.__bipostSeeded) {
      globalForDb.__bipostSeeded = (async () => {
        const { data: existing, error: selErr } = await sb
          .from("bipost_kv")
          .select("key")
          .eq("key", "seeded")
          .maybeSingle();
        if (selErr) {
          globalForDb.__bipostSeeded = undefined;
          throw new Error(`Supabase error: ${selErr.message}`);
        }
        if (existing) return;
        const now = Date.now();
        const rows = [
          { key: "seeded", value: true, updated_at: now },
          { key: "posts", value: createSeedPosts(), updated_at: now },
          { key: "votes", value: {}, updated_at: now },
          { key: "chat", value: createSeedChat(), updated_at: now },
          { key: "dms", value: createSeedDms(), updated_at: now },
          { key: "users", value: [], updated_at: now },
          { key: "presence", value: {}, updated_at: now },
        ];
        await sb
          .from("bipost_kv")
          .upsert(rows, { onConflict: "key", ignoreDuplicates: true });
      })();
    }
    await globalForDb.__bipostSeeded;
    return;
  }

  const redis = getRedis();
  if (redis) {
    if (!globalForDb.__bipostSeeded) {
      globalForDb.__bipostSeeded = (async () => {
        const already = await redis.get<boolean>(`${REDIS_PREFIX}seeded`);
        if (already) return;
        const claimed = await redis.set(`${REDIS_PREFIX}seeded`, true, {
          nx: true,
        });
        if (claimed) {
          await Promise.all([
            redis.set(`${REDIS_PREFIX}posts`, createSeedPosts()),
            redis.set(`${REDIS_PREFIX}votes`, {}),
            redis.set(`${REDIS_PREFIX}chat`, createSeedChat()),
            redis.set(`${REDIS_PREFIX}dms`, createSeedDms()),
            redis.set(`${REDIS_PREFIX}users`, []),
          ]);
        }
      })();
    }
    await globalForDb.__bipostSeeded;
    return;
  }

  const tcpRedis = getTcpRedis();
  if (tcpRedis) {
    if (!globalForDb.__bipostSeeded) {
      globalForDb.__bipostSeeded = (async () => {
        const already = await tcpRedis.get(`${REDIS_PREFIX}seeded`);
        if (already) return;
        const claimed = await tcpRedis.set(`${REDIS_PREFIX}seeded`, "true", "NX");
        if (claimed === "OK") {
          await Promise.all([
            tcpRedis.set(`${REDIS_PREFIX}posts`, JSON.stringify(createSeedPosts())),
            tcpRedis.set(`${REDIS_PREFIX}votes`, JSON.stringify({})),
            tcpRedis.set(`${REDIS_PREFIX}chat`, JSON.stringify(createSeedChat())),
            tcpRedis.set(`${REDIS_PREFIX}dms`, JSON.stringify(createSeedDms())),
            tcpRedis.set(`${REDIS_PREFIX}users`, JSON.stringify([])),
          ]);
        }
      })();
    }
    await globalForDb.__bipostSeeded;
    return;
  }

  await withLocalLock(async () => {
    await readLocalState();
  });
}

async function getCollection<T>(key: CollectionKey, fallback: T): Promise<T> {
  await ensureSeeded();

  const pool = getPgPool();
  if (pool) {
    const res = await pool.query<{ value: T }>(
      "SELECT value FROM public.bipost_kv WHERE key = $1",
      [key]
    );
    return res.rows[0]?.value ?? fallback;
  }

  const sb = getSupabaseRest();
  if (sb) {
    const { data, error } = await sb
      .from("bipost_kv")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (error) throw new Error(`Supabase read error: ${error.message}`);
    return (data?.value as T | undefined) ?? fallback;
  }

  const redis = getRedis();
  if (redis) {
    const val = await redis.get<T>(`${REDIS_PREFIX}${key}`);
    return val ?? fallback;
  }

  const tcpRedis = getTcpRedis();
  if (tcpRedis) {
    const raw = await tcpRedis.get(`${REDIS_PREFIX}${key}`);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  return withLocalLock(async () => {
    const state = await readLocalState();
    return (state[key] as unknown as T) ?? fallback;
  });
}

async function updateCollection<T, R>(
  key: CollectionKey,
  fallback: T,
  updater: (current: T) => { next: T; result: R }
): Promise<R> {
  await ensureSeeded();

  const pool = getPgPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query<{ value: T }>(
        "SELECT value FROM public.bipost_kv WHERE key = $1 FOR UPDATE",
        [key]
      );
      const current = res.rows[0]?.value ?? fallback;
      const { next, result } = updater(current);
      await client.query(
        `INSERT INTO public.bipost_kv (key, value, updated_at)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
        [key, JSON.stringify(next), Date.now()]
      );
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  const sb = getSupabaseRest();
  if (sb) {
    const { data, error: selErr } = await sb
      .from("bipost_kv")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (selErr) throw new Error(`Supabase read error: ${selErr.message}`);
    const current = (data?.value as T | undefined) ?? fallback;
    const { next, result } = updater(current);
    const { error: upErr } = await sb.from("bipost_kv").upsert(
      { key, value: next, updated_at: Date.now() },
      { onConflict: "key" }
    );
    if (upErr) throw new Error(`Supabase write error: ${upErr.message}`);
    return result;
  }

  const redis = getRedis();
  if (redis) {
    const current = (await redis.get<T>(`${REDIS_PREFIX}${key}`)) ?? fallback;
    const { next, result } = updater(current);
    await redis.set(`${REDIS_PREFIX}${key}`, next);
    return result;
  }

  const tcpRedis = getTcpRedis();
  if (tcpRedis) {
    const raw = await tcpRedis.get(`${REDIS_PREFIX}${key}`);
    let current = fallback;
    if (raw) {
      try {
        current = JSON.parse(raw) as T;
      } catch {
        current = fallback;
      }
    }
    const { next, result } = updater(current);
    await tcpRedis.set(`${REDIS_PREFIX}${key}`, JSON.stringify(next));
    return result;
  }

  return withLocalLock(async () => {
    const state = await readLocalState();
    const current = (state[key] as unknown as T) ?? fallback;
    const { next, result } = updater(current);
    (state as unknown as Record<string, unknown>)[key] = next;
    await writeLocalState(state);
    return result;
  });
}

async function touchPresence(actorId?: string): Promise<number> {
  const now = Date.now();
  const cutoff = now - 90_000;

  const redis = getRedis();
  if (redis) {
    try {
      const pKey = `${REDIS_PREFIX}presence`;
      if (actorId) {
        await redis.zadd(pKey, { score: now, member: actorId });
      }
      await redis.zremrangebyscore(pKey, 0, cutoff);
      const count = await redis.zcard(pKey);
      return Math.max(1, count);
    } catch {
      return 1;
    }
  }

  const tcpRedis = getTcpRedis();
  if (tcpRedis) {
    try {
      const pKey = `${REDIS_PREFIX}presence`;
      if (actorId) {
        await tcpRedis.zadd(pKey, now, actorId);
      }
      await tcpRedis.zremrangebyscore(pKey, 0, cutoff);
      const count = await tcpRedis.zcard(pKey);
      return Math.max(1, count);
    } catch {
      return 1;
    }
  }

  try {
    return await updateCollection<PresenceMap, number>(
      "presence",
      {},
      (current) => {
        const next: PresenceMap = {};
        for (const [k, ts] of Object.entries(current)) {
          if (ts >= cutoff) next[k] = ts;
        }
        if (actorId) {
          next[actorId] = now;
        }
        return {
          next,
          result: Math.max(1, Object.keys(next).length),
        };
      }
    );
  } catch {
    return 1;
  }
}

/* ==================== AUTH & USERS ==================== */

export async function authenticateUser(input: {
  username: string;
  password: string;
}): Promise<AuthSession> {
  const username = normalizeUsername(input.username);
  const password = input.password ?? "";
  if (!username || !password) {
    throw new Error("Kullanıcı adı ve şifre zorunludur.");
  }

  const admin = getAdminCredentials();
  if (username === admin.username) {
    if (!timingSafeStringEqual(password, admin.password)) {
      throw new Error("Kullanıcı adı veya şifre hatalı.");
    }
    return {
      uid: `admin:${admin.username}`,
      username: admin.username,
      handle: `@${admin.username}`,
      contact: "Yönetici (Admin)",
      isAdmin: true,
    };
  }

  const users = await getCollection<StoredUser[]>("users", []);
  const user = users.find((u) => u.username === username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new Error("Kullanıcı adı veya şifre hatalı.");
  }

  return {
    uid: user.uid,
    username: user.username,
    handle: user.handle,
    contact: user.contact,
    isAdmin: Boolean(user.isAdmin),
  };
}

export async function registerUser(input: {
  username: string;
  password: string;
  contact?: string;
}): Promise<AuthSession> {
  const username = normalizeUsername(input.username);
  const password = input.password ?? "";
  if (username.length < 3) {
    throw new Error("Kullanıcı adı en az 3 karakter olmalıdır.");
  }
  if (password.length < 4) {
    throw new Error("Şifre en az 4 karakter olmalıdır.");
  }

  const admin = getAdminCredentials();
  if (username === admin.username) {
    throw new Error("Bu kullanıcı adı sistem tarafından ayrılmıştır.");
  }

  return updateCollection<StoredUser[], AuthSession>("users", [], (users) => {
    if (users.some((u) => u.username === username)) {
      throw new Error("Bu kullanıcı adı zaten alınmış.");
    }

    const newUser: StoredUser = {
      uid: `u-${crypto.randomUUID().slice(0, 10)}`,
      username,
      handle: `@${username}`,
      contact: (input.contact ?? "").trim().slice(0, 120),
      passwordHash: hashPassword(password),
      isAdmin: false,
      createdAt: Date.now(),
    };

    return {
      next: [...users, newUser],
      result: {
        uid: newUser.uid,
        username: newUser.username,
        handle: newUser.handle,
        contact: newUser.contact,
        isAdmin: false,
      },
    };
  });
}

/* ==================== BOARD & POSTS ==================== */

function parseCoordinates(
  rawLat: unknown,
  rawLng: unknown
): { lat: number | null; lng: number | null } {
  const lat =
    typeof rawLat === "number"
      ? rawLat
      : typeof rawLat === "string" && rawLat.trim() !== ""
        ? Number(rawLat)
        : NaN;
  const lng =
    typeof rawLng === "number"
      ? rawLng
      : typeof rawLng === "string" && rawLng.trim() !== ""
        ? Number(rawLng)
        : NaN;

  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  ) {
    return {
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
    };
  }
  return { lat: null, lng: null };
}

function canManagePost(
  stored: StoredPost,
  sessionUserId?: string,
  isAdmin = false
): boolean {
  if (!sessionUserId) return false;
  if (isAdmin) return true;
  return (
    stored.ownerUserId === sessionUserId ||
    stored.ownerClientId === sessionUserId
  );
}

function toClientPost(
  stored: StoredPost,
  votesMap: VotesMap,
  actorId?: string,
  isAdmin = false,
  sessionUserId?: string
): Post {
  const userVote =
    actorId && votesMap[stored.id]?.[actorId]
      ? votesMap[stored.id][actorId]
      : 0;

  const isMine = Boolean(
    sessionUserId &&
      (stored.ownerUserId === sessionUserId ||
        stored.ownerClientId === sessionUserId)
  );
  const manageable = canManagePost(stored, sessionUserId, isAdmin);

  return {
    id: stored.id,
    author: stored.author,
    contact: stored.contact,
    category: stored.category,
    price: stored.price,
    location: stored.location,
    lat: typeof stored.lat === "number" ? stored.lat : null,
    lng: typeof stored.lng === "number" ? stored.lng : null,
    text: stored.text,
    image: stored.image,
    file: stored.file,
    link: stored.link,
    color: stored.color,
    votes: stored.votes,
    userVote,
    canEdit: manageable,
    canDelete: manageable,
    isMine,
    timestamp: stored.timestamp,
    editedAt: stored.editedAt,
    comments: stored.comments.map((c) => ({
      id: c.id,
      author: c.author,
      text: c.text,
      timestamp: c.timestamp,
      canDelete: Boolean(
        isAdmin || (sessionUserId && c.ownerId === sessionUserId)
      ),
    })),
  };
}

export function computeHashtags(posts: StoredPost[]): HashtagCount[] {
  const counts: Record<string, number> = {};
  for (const post of posts) {
    const tags = extractHashtags(post.text);
    for (const tag of tags) {
      counts[tag] = (counts[tag] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "tr-TR"));
}

export async function getBoardSnapshot(params: {
  actorId?: string;
  sessionUserId?: string;
  isAdmin?: boolean;
  query?: string;
  tag?: string;
  category?: string;
  sort?: "newest" | "popular";
}) {
  const [posts, votes, onlineCount] = await Promise.all([
    getCollection<StoredPost[]>("posts", []),
    getCollection<VotesMap>("votes", {}),
    touchPresence(params.actorId),
  ]);

  const hashtags = computeHashtags(posts);

  const q = (params.query ?? "").toLocaleLowerCase("tr-TR").trim();
  const tag = (params.tag ?? "").toLocaleLowerCase("tr-TR").trim();
  const category = (params.category ?? "").trim();

  let filtered = posts.filter((p) => {
    const matchTag = !tag || p.text.toLocaleLowerCase("tr-TR").includes(tag);
    const matchCategory = !category || p.category === category;
    const matchQuery =
      !q ||
      p.text.toLocaleLowerCase("tr-TR").includes(q) ||
      p.author.toLocaleLowerCase("tr-TR").includes(q) ||
      p.location.toLocaleLowerCase("tr-TR").includes(q) ||
      p.category.toLocaleLowerCase("tr-TR").includes(q) ||
      p.price.toLocaleLowerCase("tr-TR").includes(q);
    return matchTag && matchCategory && matchQuery;
  });

  if (params.sort === "popular") {
    filtered = [...filtered].sort(
      (a, b) => b.votes - a.votes || b.timestamp - a.timestamp
    );
  } else {
    filtered = [...filtered].sort((a, b) => b.timestamp - a.timestamp);
  }

  return {
    posts: filtered.map((p) =>
      toClientPost(
        p,
        votes,
        params.actorId,
        Boolean(params.isAdmin),
        params.sessionUserId
      )
    ),
    totalPosts: posts.length,
    hashtags,
    onlineCount,
    storageMode: getStorageMode(),
  };
}

export async function createPost(input: {
  author?: string;
  contact?: string;
  category?: string;
  price?: string;
  location?: string;
  lat?: number | null;
  lng?: number | null;
  text: string;
  image?: string;
  file?: PostFile | null;
  link?: string;
  color?: string;
  actorId?: string;
  sessionUserId?: string;
  isAdmin?: boolean;
}): Promise<{ post: Post; hashtags: HashtagCount[] }> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Lütfen bir ileti yazın.");
  }
  if (cleanText.length > 140) {
    throw new Error("İleti en fazla 140 karakter olabilir.");
  }

  let validatedFile: PostFile | null = null;
  if (input.file && input.file.name && input.file.data) {
    if (
      input.file.data.startsWith("data:") &&
      input.file.data.length <= 2_200_000
    ) {
      validatedFile = {
        name: input.file.name.slice(0, 120),
        size: (input.file.size || "1 KB").slice(0, 24),
        mimeType: input.file.mimeType?.slice(0, 80),
        data: input.file.data,
      };
    } else {
      throw new Error("Dosya boyutu 1.5 MB sınırını aşıyor.");
    }
  }

  const color: BandColorId = VALID_COLORS.has(input.color as BandColorId)
    ? (input.color as BandColorId)
    : "indigo";

  const coords = parseCoordinates(input.lat, input.lng);
  const cleanLocation = (input.location ?? "").trim().slice(0, 80);

  const id = `post-${crypto.randomUUID().slice(0, 8)}`;
  const newPost: StoredPost = {
    id,
    author: normalizeHandle(input.author, "@misafir"),
    contact:
      (input.contact ?? "").trim().slice(0, 120) ||
      "Canlı sohbet veya özel mesaj üzerinden ulaşabilirsiniz.",
    category: (input.category ?? "İlan / Satılık").trim().slice(0, 40),
    price: (input.price ?? "").trim().slice(0, 40),
    location: cleanLocation,
    lat: coords.lat,
    lng: coords.lng,
    text: cleanText,
    image: sanitizeImageSrc(input.image),
    file: validatedFile,
    link: sanitizeExternalUrl(input.link),
    color,
    votes: 1,
    timestamp: Date.now(),
    comments: [],
    ownerUserId: input.sessionUserId ?? null,
    ownerClientId: input.actorId,
  };

  const { hashtags } = await updateCollection<
    StoredPost[],
    { hashtags: HashtagCount[] }
  >("posts", [], (posts) => {
    const next = [newPost, ...posts].slice(0, 500);
    return { next, result: { hashtags: computeHashtags(next) } };
  });

  let votes: VotesMap = {};
  if (input.actorId) {
    votes = await updateCollection<VotesMap, VotesMap>("votes", {}, (curr) => {
      const next = { ...curr, [id]: { [input.actorId!]: 1 as const } };
      return { next, result: next };
    });
  }

  return {
    post: toClientPost(
      newPost,
      votes,
      input.actorId,
      Boolean(input.isAdmin),
      input.sessionUserId
    ),
    hashtags,
  };
}

export async function updatePost(
  postId: string,
  input: {
    text?: string;
    category?: string;
    price?: string;
    location?: string;
    lat?: number | null;
    lng?: number | null;
    contact?: string;
    link?: string;
    color?: string;
  },
  sessionUserId?: string,
  isAdmin = false,
  actorId?: string
): Promise<{ post: Post; hashtags: HashtagCount[] }> {
  if (!sessionUserId) {
    throw new Error("İlan düzenlemek için giriş yapmalısınız.");
  }

  const { updatedPost, hashtags } = await updateCollection<
    StoredPost[],
    { updatedPost: StoredPost; hashtags: HashtagCount[] }
  >("posts", [], (posts) => {
    const idx = posts.findIndex((p) => p.id === postId);
    if (idx === -1) {
      throw new Error("İlan bulunamadı.");
    }
    const existing = posts[idx];
    if (!canManagePost(existing, sessionUserId, isAdmin)) {
      throw new Error("Yalnızca kendi eklediğiniz ilanları düzenleyebilirsiniz.");
    }

    const nextText =
      typeof input.text === "string" ? input.text.trim() : existing.text;
    if (!nextText) {
      throw new Error("Lütfen bir ileti yazın.");
    }
    if (nextText.length > 140) {
      throw new Error("İleti en fazla 140 karakter olabilir.");
    }

    const nextColor: BandColorId =
      typeof input.color === "string" &&
      VALID_COLORS.has(input.color as BandColorId)
        ? (input.color as BandColorId)
        : existing.color;

    let nextLat = existing.lat ?? null;
    let nextLng = existing.lng ?? null;
    if (input.lat !== undefined || input.lng !== undefined) {
      const parsed = parseCoordinates(input.lat, input.lng);
      nextLat = parsed.lat;
      nextLng = parsed.lng;
    }

    const nextLocation =
      typeof input.location === "string"
        ? input.location.trim().slice(0, 80)
        : existing.location;

    if (!nextLocation && input.lat === undefined && input.lng === undefined) {
      nextLat = null;
      nextLng = null;
    }

    const nextPost: StoredPost = {
      ...existing,
      text: nextText,
      category:
        typeof input.category === "string" && input.category.trim()
          ? input.category.trim().slice(0, 40)
          : existing.category,
      price:
        typeof input.price === "string"
          ? input.price.trim().slice(0, 40)
          : existing.price,
      location: nextLocation,
      lat: nextLat,
      lng: nextLng,
      contact:
        typeof input.contact === "string"
          ? input.contact.trim().slice(0, 120) ||
            "Canlı sohbet veya özel mesaj üzerinden ulaşabilirsiniz."
          : existing.contact,
      link:
        typeof input.link === "string"
          ? sanitizeExternalUrl(input.link)
          : existing.link,
      color: nextColor,
      editedAt: Date.now(),
    };

    const next = [...posts];
    next[idx] = nextPost;
    return {
      next,
      result: { updatedPost: nextPost, hashtags: computeHashtags(next) },
    };
  });

  const votes = await getCollection<VotesMap>("votes", {});
  return {
    post: toClientPost(
      updatedPost,
      votes,
      actorId ?? sessionUserId,
      isAdmin,
      sessionUserId
    ),
    hashtags,
  };
}

export async function deletePost(
  postId: string,
  sessionUserId?: string,
  isAdmin = false
): Promise<{ deleted: boolean; hashtags: HashtagCount[] }> {
  if (!sessionUserId) {
    throw new Error("İlan silmek için giriş yapmalısınız.");
  }

  const result = await updateCollection<
    StoredPost[],
    { deleted: boolean; hashtags: HashtagCount[] }
  >("posts", [], (posts) => {
    const idx = posts.findIndex((p) => p.id === postId);
    if (idx === -1) {
      return {
        next: posts,
        result: { deleted: false, hashtags: computeHashtags(posts) },
      };
    }
    if (!canManagePost(posts[idx], sessionUserId, isAdmin)) {
      throw new Error("Yalnızca kendi eklediğiniz ilanları silebilirsiniz.");
    }
    const next = posts.filter((p) => p.id !== postId);
    return {
      next,
      result: { deleted: true, hashtags: computeHashtags(next) },
    };
  });

  if (result.deleted) {
    await Promise.all([
      updateCollection<VotesMap, void>("votes", {}, (curr) => {
        const next = { ...curr };
        delete next[postId];
        return { next, result: undefined };
      }),
      updateCollection<DirectMessage[], void>("dms", [], (dms) => ({
        next: dms.filter((d) => d.postId !== postId),
        result: undefined,
      })),
    ]);
  }

  return result;
}

export async function votePost(
  postId: string,
  actorId: string,
  delta: -1 | 1,
  isAdmin = false,
  sessionUserId?: string
): Promise<Post> {
  const { prev, nextVotes } = await updateCollection<
    VotesMap,
    { prev: -1 | 0 | 1; nextVotes: VotesMap }
  >("votes", {}, (curr) => {
    const postVotes = { ...(curr[postId] ?? {}) };
    const previous: -1 | 0 | 1 = postVotes[actorId] ?? 0;
    if (previous === delta) {
      delete postVotes[actorId];
    } else {
      postVotes[actorId] = delta;
    }
    const next = { ...curr, [postId]: postVotes };
    return { next, result: { prev: previous, nextVotes: next } };
  });

  const voteDiff = prev === delta ? -delta : delta - prev;

  const updatedPost = await updateCollection<StoredPost[], StoredPost>(
    "posts",
    [],
    (posts) => {
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx === -1) {
        throw new Error("İlan bulunamadı.");
      }
      const nextPost: StoredPost = {
        ...posts[idx],
        votes: posts[idx].votes + voteDiff,
      };
      const next = [...posts];
      next[idx] = nextPost;
      return { next, result: nextPost };
    }
  );

  return toClientPost(updatedPost, nextVotes, actorId, isAdmin, sessionUserId);
}

export async function addComment(
  postId: string,
  author: string | undefined,
  text: string,
  actorId?: string,
  isAdmin = false,
  sessionUserId?: string
): Promise<{ post: Post; comment: PostComment }> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error("Yorum boş olamaz.");
  }
  if (cleanText.length > 280) {
    throw new Error("Yorum en fazla 280 karakter olabilir.");
  }

  const comment: PostComment = {
    id: `c-${crypto.randomUUID().slice(0, 8)}`,
    author: normalizeHandle(author, "@misafir"),
    text: cleanText,
    timestamp: Date.now(),
    ownerId: sessionUserId,
  };

  const updatedPost = await updateCollection<StoredPost[], StoredPost>(
    "posts",
    [],
    (posts) => {
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx === -1) {
        throw new Error("İlan bulunamadı.");
      }
      const nextPost: StoredPost = {
        ...posts[idx],
        comments: [...posts[idx].comments, comment],
      };
      const next = [...posts];
      next[idx] = nextPost;
      return { next, result: nextPost };
    }
  );

  const votes = await getCollection<VotesMap>("votes", {});
  return {
    post: toClientPost(updatedPost, votes, actorId, isAdmin, sessionUserId),
    comment: { ...comment, canDelete: Boolean(sessionUserId || isAdmin) },
  };
}

export async function deleteComment(
  postId: string,
  commentId: string,
  sessionUserId?: string,
  isAdmin = false,
  actorId?: string
): Promise<Post> {
  if (!sessionUserId) {
    throw new Error("Yorum silmek için giriş yapmalısınız.");
  }

  const updatedPost = await updateCollection<StoredPost[], StoredPost>(
    "posts",
    [],
    (posts) => {
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx === -1) {
        throw new Error("İlan bulunamadı.");
      }
      const target = posts[idx].comments.find((c) => c.id === commentId);
      if (!target) {
        throw new Error("Yorum bulunamadı.");
      }
      if (!isAdmin && target.ownerId !== sessionUserId) {
        throw new Error("Bu yorumu silme yetkiniz yok.");
      }
      const nextPost: StoredPost = {
        ...posts[idx],
        comments: posts[idx].comments.filter((c) => c.id !== commentId),
      };
      const next = [...posts];
      next[idx] = nextPost;
      return { next, result: nextPost };
    }
  );

  const votes = await getCollection<VotesMap>("votes", {});
  return toClientPost(
    updatedPost,
    votes,
    actorId ?? sessionUserId,
    isAdmin,
    sessionUserId
  );
}

/* ==================== LIVE CHAT ==================== */

export async function getChatSnapshot(actorId?: string, isAdmin = false) {
  const [chat, onlineCount] = await Promise.all([
    getCollection<ChatMessage[]>("chat", []),
    touchPresence(actorId),
  ]);
  return {
    messages: chat.map((m) => ({
      ...m,
      canDelete: Boolean(isAdmin || (actorId && m.ownerId === actorId)),
    })),
    onlineCount,
  };
}

export async function addChatMessage(input: {
  author?: string;
  text: string;
  actorId?: string;
  isAdmin?: boolean;
}): Promise<ChatMessage> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Mesaj boş olamaz.");
  }
  if (cleanText.length > 300) {
    throw new Error("Mesaj en fazla 300 karakter olabilir.");
  }

  const author = normalizeHandle(input.author, "@sen");
  let hash = 0;
  for (let i = 0; i < author.length; i++) {
    hash = (hash * 31 + author.charCodeAt(i)) % CHAT_COLORS.length;
  }

  const now = Date.now();
  const message: ChatMessage = {
    id: `chat-${crypto.randomUUID().slice(0, 8)}`,
    author,
    text: cleanText,
    time: formatClockTR(now),
    timestamp: now,
    color: input.isAdmin
      ? "text-amber-600"
      : CHAT_COLORS[Math.abs(hash) % CHAT_COLORS.length],
    ownerId: input.actorId,
  };

  await updateCollection<ChatMessage[], void>("chat", [], (chat) => ({
    next: [...chat, message].slice(-100),
    result: undefined,
  }));

  void touchPresence(input.actorId);
  return { ...message, canDelete: true };
}

export async function deleteChatMessage(
  messageId: string,
  actorId?: string,
  isAdmin = false
): Promise<boolean> {
  return updateCollection<ChatMessage[], boolean>("chat", [], (chat) => {
    const target = chat.find((m) => m.id === messageId);
    if (!target) return { next: chat, result: false };
    if (!isAdmin && (!actorId || target.ownerId !== actorId)) {
      throw new Error("Bu sohbet mesajını silme yetkiniz yok.");
    }
    return {
      next: chat.filter((m) => m.id !== messageId),
      result: true,
    };
  });
}

/* ==================== DIRECT MESSAGES ==================== */

export async function getDirectMessages(params: {
  handle?: string;
  actorId?: string;
  isAdmin?: boolean;
}): Promise<DirectMessage[]> {
  const dms = await getCollection<DirectMessage[]>("dms", []);

  if (params.isAdmin) {
    return [...dms]
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((dm) => ({ ...dm, canDelete: true }));
  }

  const normalized = params.handle
    ? normalizeHandle(params.handle, "").toLocaleLowerCase("tr-TR")
    : "";

  return dms
    .filter((dm) => {
      const byClient =
        Boolean(params.actorId) && dm.senderClientId === params.actorId;
      const byHandle =
        Boolean(normalized) &&
        (dm.from.toLocaleLowerCase("tr-TR") === normalized ||
          dm.to.toLocaleLowerCase("tr-TR") === normalized);
      return byClient || byHandle;
    })
    .sort((a, b) => b.timestamp - a.timestamp)
    .map((dm) => ({
      ...dm,
      canDelete: Boolean(
        params.actorId && dm.senderClientId === params.actorId
      ),
    }));
}

export async function sendDirectMessage(input: {
  from?: string;
  to: string;
  text: string;
  postId?: string;
  postSnippet?: string;
  actorId: string;
  alsoPostToChat?: boolean;
  isAdmin?: boolean;
}): Promise<DirectMessage> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Lütfen bir mesaj yazın.");
  }
  if (cleanText.length > 400) {
    throw new Error("Özel mesaj en fazla 400 karakter olabilir.");
  }

  const from = normalizeHandle(input.from, "@sen");
  const to = normalizeHandle(input.to, "@kullanici");
  const now = Date.now();

  const dm: DirectMessage = {
    id: `dm-${crypto.randomUUID().slice(0, 8)}`,
    from,
    to,
    postId: input.postId,
    postSnippet: input.postSnippet?.slice(0, 90),
    text: cleanText,
    time: formatClockTR(now),
    timestamp: now,
    senderClientId: input.actorId,
  };

  await updateCollection<DirectMessage[], void>("dms", [], (dms) => ({
    next: [dm, ...dms].slice(0, 200),
    result: undefined,
  }));

  if (input.alsoPostToChat) {
    await updateCollection<ChatMessage[], void>("chat", [], (chat) => ({
      next: [
        ...chat,
        {
          id: `chat-${crypto.randomUUID().slice(0, 8)}`,
          author: `${from} → ${to}`,
          text: cleanText,
          time: formatClockTR(now),
          timestamp: now,
          color: input.isAdmin ? "text-amber-600" : "text-indigo-600",
          ownerId: input.actorId,
        },
      ].slice(-100),
      result: undefined,
    }));
  }

  return { ...dm, canDelete: true };
}

export async function deleteDirectMessage(
  dmId: string,
  actorId?: string,
  isAdmin = false
): Promise<boolean> {
  return updateCollection<DirectMessage[], boolean>("dms", [], (dms) => {
    const target = dms.find((m) => m.id === dmId);
    if (!target) return { next: dms, result: false };
    if (!isAdmin && (!actorId || target.senderClientId !== actorId)) {
      throw new Error("Bu özel mesajı silme yetkiniz yok.");
    }
    return {
      next: dms.filter((m) => m.id !== dmId),
      result: true,
    };
  });
}
