/**
 * bunny.net Stream integration.
 *
 * Real flow (no mocks): create a video object in the Stream library, upload the
 * binary to it, then read back the transcode status. Credentials come from the
 * environment (see .env.example). When bunny.net is NOT configured, every entry
 * point throws `BunnyNotConfiguredError` instead of pretending to succeed — the
 * caller turns that into a clear "bunny.net 未設定" message. Nothing here ever
 * fabricates a fake video or a fake success.
 *
 * Server-only module (uses the API key). Never import from a client component.
 */

import { createHash } from "node:crypto";

const STREAM_API_BASE = "https://video.bunnycdn.com";
const IFRAME_EMBED_BASE = "https://iframe.mediadelivery.net/embed";

/** Default lifetime of a signed playback URL (seconds). Kept short on purpose. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60 * 3; // 3 hours

export interface BunnyConfig {
  libraryId: string;
  apiKey: string;
  cdnHostname: string;
}

/** bunny.net Stream numeric transcode status values. */
export const BUNNY_STATUS = {
  CREATED: 0,
  UPLOADED: 1,
  PROCESSING: 2,
  TRANSCODING: 3,
  FINISHED: 4,
  ERROR: 5,
  UPLOAD_FAILED: 6,
  JIT_SEGMENTING: 7,
  JIT_PLAYLISTS_CREATED: 8,
} as const;

export class BunnyNotConfiguredError extends Error {
  readonly code = "BUNNY_NOT_CONFIGURED";
  readonly missing: string[];
  constructor(missing: string[]) {
    super(
      "bunny.net (Stream) が未設定です。BUNNY_STREAM_LIBRARY_ID / BUNNY_STREAM_API_KEY / BUNNY_STREAM_CDN_HOSTNAME を .env に設定してください。",
    );
    this.name = "BunnyNotConfiguredError";
    this.missing = missing;
  }
}

export class BunnyApiError extends Error {
  readonly code = "BUNNY_API_ERROR";
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "BunnyApiError";
    this.status = status;
  }
}

/**
 * An env value counts as "unset" if it is empty or still the .env.example
 * placeholder (starts with "your-" or contains an angle-bracket token).
 */
function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const v = value.trim();
  if (v === "") return true;
  if (v.startsWith("your-")) return true;
  if (v.includes("<") || v.includes(">")) return true;
  return false;
}

/**
 * Reads the bunny.net config from the environment. Returns the list of missing
 * (or placeholder) variable names so callers can report exactly what to set.
 */
export function readBunnyConfig(): {
  config: BunnyConfig | null;
  missing: string[];
} {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID;
  const apiKey = process.env.BUNNY_STREAM_API_KEY;
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME;

  const missing: string[] = [];
  if (isPlaceholder(libraryId)) missing.push("BUNNY_STREAM_LIBRARY_ID");
  if (isPlaceholder(apiKey)) missing.push("BUNNY_STREAM_API_KEY");
  if (isPlaceholder(cdnHostname)) missing.push("BUNNY_STREAM_CDN_HOSTNAME");

  if (missing.length > 0) {
    return { config: null, missing };
  }

  return {
    config: {
      libraryId: (libraryId as string).trim(),
      apiKey: (apiKey as string).trim(),
      cdnHostname: (cdnHostname as string).trim().replace(/^https?:\/\//, ""),
    },
    missing: [],
  };
}

export function isBunnyConfigured(): boolean {
  return readBunnyConfig().config !== null;
}

/** Returns the config or throws BunnyNotConfiguredError. */
export function requireBunnyConfig(): BunnyConfig {
  const { config, missing } = readBunnyConfig();
  if (!config) {
    throw new BunnyNotConfiguredError(missing);
  }
  return config;
}

export interface BunnyVideo {
  guid: string;
  title: string;
  status: number;
  /** length in seconds */
  length: number;
}

interface BunnyVideoResponse {
  guid?: string;
  title?: string;
  status?: number;
  length?: number;
}

/** Creates an empty video object in the Stream library and returns its GUID. */
export async function createBunnyVideo(title: string): Promise<BunnyVideo> {
  const config = requireBunnyConfig();
  const res = await fetch(
    `${STREAM_API_BASE}/library/${config.libraryId}/videos`,
    {
      method: "POST",
      headers: {
        AccessKey: config.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ title }),
    },
  );

  if (!res.ok) {
    const detail = await safeText(res);
    throw new BunnyApiError(
      `bunny.net の動画作成に失敗しました (HTTP ${res.status})${detail ? `: ${detail}` : ""}`,
      res.status,
    );
  }

  const data = (await res.json()) as BunnyVideoResponse;
  if (!data.guid) {
    throw new BunnyApiError(
      "bunny.net の応答に動画GUIDが含まれていませんでした。",
      502,
    );
  }
  return normalizeVideo(data);
}

/** Uploads the video binary to a previously-created video object. */
export async function uploadBunnyVideo(
  guid: string,
  body: ArrayBuffer | Uint8Array,
): Promise<void> {
  const config = requireBunnyConfig();
  // Normalize to a plain ArrayBuffer so the value is a well-typed BodyInit. A raw
  // Uint8Array<ArrayBufferLike> is not assignable to BodyInit under current DOM
  // lib types (its backing buffer could in theory be a SharedArrayBuffer); the
  // copy below yields a definite ArrayBuffer carrying the exact same octets.
  const buffer: ArrayBuffer =
    body instanceof Uint8Array
      ? (body.buffer.slice(
          body.byteOffset,
          body.byteOffset + body.byteLength,
        ) as ArrayBuffer)
      : body;
  const res = await fetch(
    `${STREAM_API_BASE}/library/${config.libraryId}/videos/${guid}`,
    {
      method: "PUT",
      headers: {
        AccessKey: config.apiKey,
        "Content-Type": "application/octet-stream",
      },
      body: buffer,
    },
  );

  if (!res.ok) {
    const detail = await safeText(res);
    throw new BunnyApiError(
      `bunny.net への動画アップロードに失敗しました (HTTP ${res.status})${detail ? `: ${detail}` : ""}`,
      res.status,
    );
  }
}

/** Fetches the current status/metadata of a video from bunny.net. */
export async function getBunnyVideo(guid: string): Promise<BunnyVideo> {
  const config = requireBunnyConfig();
  const res = await fetch(
    `${STREAM_API_BASE}/library/${config.libraryId}/videos/${guid}`,
    {
      method: "GET",
      headers: { AccessKey: config.apiKey, Accept: "application/json" },
    },
  );

  if (!res.ok) {
    const detail = await safeText(res);
    throw new BunnyApiError(
      `bunny.net の動画情報取得に失敗しました (HTTP ${res.status})${detail ? `: ${detail}` : ""}`,
      res.status,
    );
  }

  const data = (await res.json()) as BunnyVideoResponse;
  return normalizeVideo({ ...data, guid: data.guid ?? guid });
}

export interface BunnyPlayback {
  /** iframe embed URL (handles HLS + the processing UI). */
  iframeUrl: string;
  /** direct HLS manifest (needs an HLS-capable player). */
  hlsUrl: string;
  thumbnailUrl: string;
}

/**
 * Builds the public playback URLs for a video. The iframe embed only needs the
 * library id + GUID (no API key), so it is safe to render client-side.
 */
export function buildPlayback(
  libraryId: string,
  guid: string,
  cdnHostname?: string,
): BunnyPlayback {
  const host = cdnHostname?.replace(/^https?:\/\//, "");
  return {
    iframeUrl: `${IFRAME_EMBED_BASE}/${libraryId}/${guid}?autoplay=false&preload=true`,
    hlsUrl: host ? `https://${host}/${guid}/playlist.m3u8` : "",
    thumbnailUrl: host ? `https://${host}/${guid}/thumbnail.jpg` : "",
  };
}

/** Human-readable Japanese label + a rough "playable" flag for a status. */
export function describeBunnyStatus(status: number | null): {
  label: string;
  playable: boolean;
  failed: boolean;
} {
  switch (status) {
    case BUNNY_STATUS.CREATED:
    case BUNNY_STATUS.UPLOADED:
    case BUNNY_STATUS.PROCESSING:
    case BUNNY_STATUS.TRANSCODING:
    case BUNNY_STATUS.JIT_SEGMENTING:
      return { label: "処理中", playable: false, failed: false };
    case BUNNY_STATUS.FINISHED:
    case BUNNY_STATUS.JIT_PLAYLISTS_CREATED:
      return { label: "再生可能", playable: true, failed: false };
    case BUNNY_STATUS.ERROR:
    case BUNNY_STATUS.UPLOAD_FAILED:
      return { label: "エラー", playable: false, failed: true };
    default:
      return { label: "未アップロード", playable: false, failed: false };
  }
}

// ---------------------------------------------------------------------------
// Signed (time-limited) playback URLs — bunny.net Token Authentication.
//
// The iframe embed and the CDN media URLs can be protected with bunny.net's
// "Token Authentication". The token is a SHA-256 hash of a secret key + the
// resource + an `expires` UNIX timestamp. After `expires` passes, bunny.net's
// edge returns 403 for the same URL, so a leaked link stops working. The secret
// key NEVER leaves the server — only the derived token + expires go to the
// client, and only after the server has verified the viewer's entitlement.
//
// Two token flavours (both implemented, both real):
//   - Embed token:  SHA256_hex(tokenKey + videoGuid + expires)      -> iframe URL
//   - Path token:   SHA256_hex(tokenKey + path      + expires)      -> CDN URL
// ---------------------------------------------------------------------------

export class BunnySigningNotConfiguredError extends Error {
  readonly code = "BUNNY_SIGNING_NOT_CONFIGURED";
  constructor() {
    super(
      "bunny.net の署名鍵 (BUNNY_STREAM_TOKEN_KEY) が未設定です。署名付きURLを発行できません。",
    );
    this.name = "BunnySigningNotConfiguredError";
  }
}

/** Reads the URL-token-authentication key, or null if unset/placeholder. */
export function readBunnyTokenKey(): string | null {
  const key = process.env.BUNNY_STREAM_TOKEN_KEY;
  if (isPlaceholder(key)) return null;
  return (key as string).trim();
}

export function isBunnySigningConfigured(): boolean {
  return readBunnyTokenKey() !== null;
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/**
 * Embed token = SHA256_hex(tokenKey + videoGuid + expires). `expires` is a UNIX
 * timestamp (seconds). This is the token bunny.net checks on the iframe embed.
 */
export function signBunnyEmbedToken(
  tokenKey: string,
  guid: string,
  expires: number,
): string {
  return sha256Hex(`${tokenKey}${guid}${expires}`);
}

/**
 * Path token = SHA256_hex(tokenKey + path + expires), for direct CDN media URLs
 * (e.g. the HLS manifest). `path` is the URL path incl. leading slash.
 */
export function signBunnyPathToken(
  tokenKey: string,
  path: string,
  expires: number,
): string {
  return sha256Hex(`${tokenKey}${path}${expires}`);
}

export interface SignedPlayback {
  /** Time-limited iframe embed URL (token + expires appended). */
  iframeUrl: string;
  /** Time-limited HLS manifest URL, or "" when no CDN hostname is known. */
  hlsUrl: string;
  /** UNIX timestamp (seconds) after which the token is rejected. */
  expires: number;
}

/**
 * Builds a signed, time-limited playback bundle for a video. Throws
 * `BunnySigningNotConfiguredError` when the signing key is unset — it NEVER
 * fabricates an unsigned/fake URL. Callers turn that into an honest "準備中"
 * state rather than shipping an unprotected link.
 *
 * @param expiresAt absolute expiry as a UNIX timestamp (seconds). Defaults to
 *                  now + SIGNED_URL_TTL_SECONDS.
 */
export function buildSignedPlayback(
  libraryId: string,
  guid: string,
  options: { cdnHostname?: string; expiresAt?: number } = {},
): SignedPlayback {
  const tokenKey = readBunnyTokenKey();
  if (!tokenKey) {
    throw new BunnySigningNotConfiguredError();
  }
  const expires =
    options.expiresAt ?? Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;

  const embedToken = signBunnyEmbedToken(tokenKey, guid, expires);
  const iframeUrl =
    `${IFRAME_EMBED_BASE}/${libraryId}/${guid}` +
    `?token=${embedToken}&expires=${expires}&autoplay=false&preload=true`;

  let hlsUrl = "";
  const host = options.cdnHostname?.replace(/^https?:\/\//, "");
  if (host) {
    const path = `/${guid}/playlist.m3u8`;
    const pathToken = signBunnyPathToken(tokenKey, path, expires);
    hlsUrl = `https://${host}${path}?token=${pathToken}&expires=${expires}`;
  }

  return { iframeUrl, hlsUrl, expires };
}

/**
 * Verifies a previously-issued embed token: recomputes it from the secret key
 * and checks it has not expired. Used by our own playback endpoint to reject
 * tampered or stale tokens (the CDN enforces the same rule at the edge). A
 * `null`/unset signing key means verification always fails closed.
 */
export function verifyBunnyEmbedToken(
  guid: string,
  token: string,
  expires: number,
  now: number = Math.floor(Date.now() / 1000),
): { valid: boolean; reason?: "expired" | "bad_token" | "not_configured" } {
  const tokenKey = readBunnyTokenKey();
  if (!tokenKey) return { valid: false, reason: "not_configured" };
  if (!Number.isFinite(expires) || expires <= now) {
    return { valid: false, reason: "expired" };
  }
  const expected = signBunnyEmbedToken(tokenKey, guid, expires);
  // constant-length hex compare; both are 64-char sha256 hex strings.
  if (expected.length !== token.length || expected !== token) {
    return { valid: false, reason: "bad_token" };
  }
  return { valid: true };
}

function normalizeVideo(data: BunnyVideoResponse): BunnyVideo {
  return {
    guid: String(data.guid),
    title: data.title ?? "",
    status: typeof data.status === "number" ? data.status : 0,
    length: typeof data.length === "number" ? data.length : 0,
  };
}

async function safeText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    return text.slice(0, 300);
  } catch {
    return "";
  }
}
