import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Redis } from "@upstash/redis";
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
  BandColorId,
  ChatMessage,
  DirectMessage,
  HashtagCount,
  Post,
  PostComment,
  PostFile,
  StoredPost,
} from "./types";

interface DatabaseState {
  posts: StoredPost[];
  chat: ChatMessage[];
  dms: DirectMessage[];
  votes: Record<string, Record<string, -1 | 1>>;
  presence: Record<string, number>;
}

const REDIS_KEY = "bipost:state:v1";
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

function getRedisClient(): Redis | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export function getStorageMode(): "upstash-redis" | "local-json" {
  return getRedisClient() ? "upstash-redis" : "local-json";
}

function getLocalFilePath(): string {
  if (process.env.VERCEL) {
    return "/tmp/bipost-state.json";
  }
  return path.join(process.cwd(), ".data", "bipost-state.json");
}

function createInitialState(): DatabaseState {
  return {
    posts: createSeedPosts(),
    chat: createSeedChat(),
    dms: createSeedDms(),
    votes: {},
    presence: {},
  };
}

// Keep an in-memory copy across warm serverless invocations
const globalForStore = globalThis as unknown as {
  __bipostState?: DatabaseState;
};

async function readState(): Promise<DatabaseState> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const existing = await redis.get<DatabaseState>(REDIS_KEY);
      if (existing && Array.isArray(existing.posts)) {
        return {
          posts: existing.posts,
          chat: Array.isArray(existing.chat) ? existing.chat : createSeedChat(),
          dms: Array.isArray(existing.dms) ? existing.dms : [],
          votes: existing.votes ?? {},
          presence: existing.presence ?? {},
        };
      }
      const seeded = createInitialState();
      await redis.set(REDIS_KEY, seeded);
      return seeded;
    } catch (err) {
      console.error("[bipost] Upstash Redis read error, falling back:", err);
    }
  }

  if (globalForStore.__bipostState) {
    return globalForStore.__bipostState;
  }

  const filePath = getLocalFilePath();
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as DatabaseState;
    if (parsed && Array.isArray(parsed.posts)) {
      globalForStore.__bipostState = {
        posts: parsed.posts,
        chat: Array.isArray(parsed.chat) ? parsed.chat : createSeedChat(),
        dms: Array.isArray(parsed.dms) ? parsed.dms : [],
        votes: parsed.votes ?? {},
        presence: parsed.presence ?? {},
      };
      return globalForStore.__bipostState;
    }
  } catch {
    // First boot: initialize seed state
  }

  const seeded = createInitialState();
  globalForStore.__bipostState = seeded;
  await persistState(seeded);
  return seeded;
}

async function persistState(state: DatabaseState): Promise<void> {
  globalForStore.__bipostState = state;

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(REDIS_KEY, state);
      return;
    } catch (err) {
      console.error("[bipost] Upstash Redis write error:", err);
    }
  }

  const filePath = getLocalFilePath();
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(state, null, 2), "utf-8");
  } catch (err) {
    console.error("[bipost] Local JSON write error:", err);
  }
}

function touchPresence(state: DatabaseState, clientId?: string): number {
  const now = Date.now();
  const cutoff = now - 90_000;
  for (const key of Object.keys(state.presence)) {
    if (state.presence[key] < cutoff) {
      delete state.presence[key];
    }
  }
  if (clientId) {
    state.presence[clientId] = now;
  }
  return Math.max(1, Object.keys(state.presence).length);
}

function toClientPost(
  stored: StoredPost,
  votesMap: Record<string, Record<string, -1 | 1>>,
  clientId?: string
): Post {
  const userVote =
    clientId && votesMap[stored.id]?.[clientId]
      ? votesMap[stored.id][clientId]
      : 0;
  return {
    id: stored.id,
    author: stored.author,
    contact: stored.contact,
    category: stored.category,
    price: stored.price,
    location: stored.location,
    text: stored.text,
    image: stored.image,
    file: stored.file,
    link: stored.link,
    color: stored.color,
    votes: stored.votes,
    userVote,
    canDelete: Boolean(clientId && stored.ownerClientId === clientId),
    timestamp: stored.timestamp,
    comments: stored.comments,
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
  clientId?: string;
  query?: string;
  tag?: string;
  category?: string;
  sort?: "newest" | "popular";
}) {
  const state = await readState();
  const onlineCount = touchPresence(state, params.clientId);
  if (params.clientId) {
    // Persist presence silently without blocking unnecessarily
    void persistState(state);
  }

  const hashtags = computeHashtags(state.posts);

  const q = (params.query ?? "").toLocaleLowerCase("tr-TR").trim();
  const tag = (params.tag ?? "").toLocaleLowerCase("tr-TR").trim();
  const category = (params.category ?? "").trim();

  let filtered = state.posts.filter((p) => {
    const matchTag =
      !tag || p.text.toLocaleLowerCase("tr-TR").includes(tag);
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
    filtered = [...filtered].sort((a, b) => b.votes - a.votes || b.timestamp - a.timestamp);
  } else {
    filtered = [...filtered].sort((a, b) => b.timestamp - a.timestamp);
  }

  return {
    posts: filtered.map((p) => toClientPost(p, state.votes, params.clientId)),
    totalPosts: state.posts.length,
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
  text: string;
  image?: string;
  file?: PostFile | null;
  link?: string;
  color?: string;
  clientId?: string;
}): Promise<Post> {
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

  const state = await readState();
  const id = `post-${crypto.randomUUID().slice(0, 8)}`;

  const newPost: StoredPost = {
    id,
    author: normalizeHandle(input.author, "@misafir"),
    contact:
      (input.contact ?? "").trim().slice(0, 120) ||
      "Canlı sohbet veya özel mesaj üzerinden ulaşabilirsiniz.",
    category: (input.category ?? "İlan / Satılık").trim().slice(0, 40),
    price: (input.price ?? "").trim().slice(0, 40),
    location: (input.location ?? "").trim().slice(0, 60),
    text: cleanText,
    image: sanitizeImageSrc(input.image),
    file: validatedFile,
    link: sanitizeExternalUrl(input.link),
    color,
    votes: 1,
    timestamp: Date.now(),
    comments: [],
    ownerClientId: input.clientId,
  };

  state.posts.unshift(newPost);
  // Keep latest 150 posts to stay lean in Redis/JSON
  if (state.posts.length > 150) {
    state.posts = state.posts.slice(0, 150);
  }

  if (input.clientId) {
    state.votes[id] = { [input.clientId]: 1 };
  }

  await persistState(state);
  return toClientPost(newPost, state.votes, input.clientId);
}

export async function deletePost(
  postId: string,
  clientId?: string
): Promise<boolean> {
  if (!clientId) return false;
  const state = await readState();
  const idx = state.posts.findIndex((p) => p.id === postId);
  if (idx === -1) return false;
  if (state.posts[idx].ownerClientId !== clientId) {
    throw new Error("Yalnızca kendi eklediğiniz ilanları silebilirsiniz.");
  }
  state.posts.splice(idx, 1);
  delete state.votes[postId];
  await persistState(state);
  return true;
}

export async function votePost(
  postId: string,
  clientId: string,
  delta: -1 | 1
): Promise<Post> {
  const state = await readState();
  const post = state.posts.find((p) => p.id === postId);
  if (!post) {
    throw new Error("İlan bulunamadı.");
  }

  if (!state.votes[postId]) {
    state.votes[postId] = {};
  }

  const prev = state.votes[postId][clientId] ?? 0;
  if (prev === delta) {
    post.votes -= delta;
    delete state.votes[postId][clientId];
  } else {
    post.votes += delta - prev;
    state.votes[postId][clientId] = delta;
  }

  await persistState(state);
  return toClientPost(post, state.votes, clientId);
}

export async function addComment(
  postId: string,
  author: string | undefined,
  text: string,
  clientId?: string
): Promise<{ post: Post; comment: PostComment }> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error("Yorum boş olamaz.");
  }
  if (cleanText.length > 280) {
    throw new Error("Yorum en fazla 280 karakter olabilir.");
  }

  const state = await readState();
  const post = state.posts.find((p) => p.id === postId);
  if (!post) {
    throw new Error("İlan bulunamadı.");
  }

  const comment: PostComment = {
    id: `c-${crypto.randomUUID().slice(0, 8)}`,
    author: normalizeHandle(author, "@misafir"),
    text: cleanText,
    timestamp: Date.now(),
  };

  post.comments.push(comment);
  await persistState(state);
  return {
    post: toClientPost(post, state.votes, clientId),
    comment,
  };
}

export async function getChatSnapshot(clientId?: string) {
  const state = await readState();
  const onlineCount = touchPresence(state, clientId);
  if (clientId) {
    void persistState(state);
  }
  return {
    messages: state.chat,
    onlineCount,
  };
}

export async function addChatMessage(input: {
  author?: string;
  text: string;
  clientId?: string;
}): Promise<ChatMessage> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Mesaj boş olamaz.");
  }
  if (cleanText.length > 300) {
    throw new Error("Mesaj en fazla 300 karakter olabilir.");
  }

  const state = await readState();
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
    color: CHAT_COLORS[Math.abs(hash) % CHAT_COLORS.length],
  };

  state.chat.push(message);
  if (state.chat.length > 100) {
    state.chat = state.chat.slice(-100);
  }
  touchPresence(state, input.clientId);
  await persistState(state);
  return message;
}

export async function getDirectMessages(params: {
  handle?: string;
  clientId?: string;
}): Promise<DirectMessage[]> {
  const state = await readState();
  const normalized = params.handle
    ? normalizeHandle(params.handle, "").toLocaleLowerCase("tr-TR")
    : "";

  return state.dms
    .filter((dm) => {
      const byClient =
        Boolean(params.clientId) && dm.senderClientId === params.clientId;
      const byHandle =
        Boolean(normalized) &&
        (dm.from.toLocaleLowerCase("tr-TR") === normalized ||
          dm.to.toLocaleLowerCase("tr-TR") === normalized);
      return byClient || byHandle;
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

export async function sendDirectMessage(input: {
  from?: string;
  to: string;
  text: string;
  postId?: string;
  postSnippet?: string;
  clientId: string;
  alsoPostToChat?: boolean;
}): Promise<DirectMessage> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Lütfen bir mesaj yazın.");
  }
  if (cleanText.length > 400) {
    throw new Error("Özel mesaj en fazla 400 karakter olabilir.");
  }

  const state = await readState();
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
    senderClientId: input.clientId,
  };

  state.dms.unshift(dm);
  if (state.dms.length > 200) {
    state.dms = state.dms.slice(0, 200);
  }

  if (input.alsoPostToChat) {
    state.chat.push({
      id: `chat-${crypto.randomUUID().slice(0, 8)}`,
      author: `${from} → ${to}`,
      text: cleanText,
      time: formatClockTR(now),
      timestamp: now,
      color: "text-indigo-600",
    });
    if (state.chat.length > 100) {
      state.chat = state.chat.slice(-100);
    }
  }

  await persistState(state);
  return dm;
}
