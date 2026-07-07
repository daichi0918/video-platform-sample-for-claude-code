import {
  getLesson,
  getLessonCourseId,
  type Lesson,
} from "@/lib/courses";
import { canViewLesson, hasPurchasedCourse } from "@/lib/entitlements";
import {
  buildSignedPlayback,
  describeBunnyStatus,
  isBunnyConfigured,
  isBunnySigningConfigured,
  readBunnyConfig,
  SIGNED_URL_TTL_SECONDS,
} from "@/lib/bunny";

/**
 * Server-side gatekeeper for protected video playback (Sprint 5).
 *
 * This is the SINGLE place that decides whether a viewer may play a lesson and,
 * if so, mints the time-limited signed URL. Both the learn page (server
 * component) and the playback API route call it, so the rule is enforced
 * identically everywhere:
 *
 *   1. The lesson must exist.
 *   2. The viewer must be allowed to view it — a free preview OR a purchaser of
 *      the owning course (`canViewLesson`). Otherwise access is `forbidden`
 *      (the API returns 403). A logged-out viewer is never a purchaser.
 *   3. Only after (1) + (2) do we build a signed URL — and only when bunny.net
 *      and its signing key are configured AND the video has finished
 *      transcoding. Any gap yields an honest `unavailable` state with a reason,
 *      never a fake or unsigned URL, and never leaks the permanent embed URL.
 *
 * Server-only module. Never import from a client component.
 */

export type PlaybackUnavailableReason =
  | "no_video"
  | "bunny_not_configured"
  | "signing_not_configured"
  | "processing"
  | "video_error"
  | "sign_failed";

export type PlaybackState =
  | {
      status: "ready";
      /** Time-limited signed iframe embed URL. */
      url: string;
      /** UNIX seconds after which the URL stops working (bunny returns 403). */
      expires: number;
      /** Seconds until expiry, for the client. */
      expiresInSeconds: number;
    }
  | {
      status: "unavailable";
      reason: PlaybackUnavailableReason;
      message: string;
    };

export type PlaybackAccess =
  | { allowed: false; reason: "not_found" | "forbidden" }
  | {
      allowed: true;
      lesson: Lesson;
      courseId: string;
      purchased: boolean;
      playback: PlaybackState;
    };

const UNAVAILABLE_MESSAGES: Record<PlaybackUnavailableReason, string> = {
  no_video: "この レッスンにはまだ動画がアップロードされていません。",
  bunny_not_configured:
    "動画配信 (bunny.net) がこの環境では未設定のため、動画を再生できません。",
  signing_not_configured:
    "署名鍵が未設定のため、保護された再生URLを発行できません。",
  processing: "動画は変換処理中です。しばらくしてから再度お試しください。",
  video_error:
    "動画の処理に失敗しました。管理者に連絡するか、時間をおいて再度お試しください。",
  sign_failed: "再生URLの発行に失敗しました。時間をおいて再度お試しください。",
};

function unavailable(reason: PlaybackUnavailableReason): PlaybackState {
  return { status: "unavailable", reason, message: UNAVAILABLE_MESSAGES[reason] };
}

/**
 * Computes the playback state for an ALREADY-authorized lesson. Never throws —
 * every failure path maps to an `unavailable` reason so the caller can render a
 * graceful panel instead of crashing (contract condition 8).
 */
export function resolvePlaybackState(
  lesson: Lesson,
  expiresAt?: number,
): PlaybackState {
  if (!lesson.bunnyVideoGuid || !lesson.bunnyLibraryId) {
    return unavailable("no_video");
  }
  if (!isBunnyConfigured()) {
    return unavailable("bunny_not_configured");
  }
  if (!isBunnySigningConfigured()) {
    return unavailable("signing_not_configured");
  }

  const statusInfo = describeBunnyStatus(lesson.videoStatus);
  if (statusInfo.failed) {
    return unavailable("video_error");
  }
  if (!statusInfo.playable) {
    return unavailable("processing");
  }

  try {
    const { cdnHostname } = readBunnyConfig().config ?? {};
    const expires =
      expiresAt ?? Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
    const signed = buildSignedPlayback(lesson.bunnyLibraryId, lesson.bunnyVideoGuid, {
      cdnHostname,
      expiresAt: expires,
    });
    const now = Math.floor(Date.now() / 1000);
    return {
      status: "ready",
      url: signed.iframeUrl,
      expires: signed.expires,
      expiresInSeconds: Math.max(0, signed.expires - now),
    };
  } catch {
    // Signing key vanished between the check and the build, or any other issue.
    return unavailable("sign_failed");
  }
}

/**
 * Full access resolution for a lesson: existence + entitlement + playback.
 *
 * `userId` may be null (logged out). A logged-out or non-purchasing viewer of a
 * non-free lesson gets `{ allowed: false, reason: "forbidden" }`, which the API
 * turns into 403 — the load-bearing access control for signed URLs.
 */
export async function resolveLessonPlayback(
  userId: string | null,
  lessonId: string,
  options: { expiresAt?: number } = {},
): Promise<PlaybackAccess> {
  const lesson = await getLesson(lessonId);
  if (!lesson) {
    return { allowed: false, reason: "not_found" };
  }
  const courseId = await getLessonCourseId(lessonId);
  if (!courseId) {
    return { allowed: false, reason: "not_found" };
  }

  const purchased = await hasPurchasedCourse(userId, courseId);
  if (!canViewLesson(lesson, purchased)) {
    return { allowed: false, reason: "forbidden" };
  }

  return {
    allowed: true,
    lesson,
    courseId,
    purchased,
    playback: resolvePlaybackState(lesson, options.expiresAt),
  };
}

/**
 * Access check WITHOUT building a signed URL — used by the progress API, which
 * needs to know whether the viewer may watch the lesson (and thus record
 * progress) but does not need a playback URL.
 */
export async function resolveLessonAccess(
  userId: string | null,
  lessonId: string,
): Promise<
  | { allowed: false; reason: "not_found" | "forbidden" }
  | { allowed: true; lesson: Lesson; courseId: string; purchased: boolean }
> {
  const lesson = await getLesson(lessonId);
  if (!lesson) return { allowed: false, reason: "not_found" };
  const courseId = await getLessonCourseId(lessonId);
  if (!courseId) return { allowed: false, reason: "not_found" };

  const purchased = await hasPurchasedCourse(userId, courseId);
  if (!canViewLesson(lesson, purchased)) {
    return { allowed: false, reason: "forbidden" };
  }
  return { allowed: true, lesson, courseId, purchased };
}
