import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { resolveLessonPlayback } from "@/lib/playback";

/**
 * GET /api/lessons/[lessonId]/playback
 *
 * Issues a time-limited signed playback URL for a lesson — but ONLY after
 * verifying the viewer is entitled to it on the server. This is the endpoint the
 * client retries against and the load-bearing access control for signed URLs:
 *
 *   - Viewer not allowed (logged out or not a purchaser of a paid lesson) -> 403,
 *     and NO url/token is ever emitted.
 *   - Allowed but the video is missing / bunny.net unconfigured / still
 *     transcoding -> 200 with `{ status: "unavailable", reason }` (an honest
 *     "準備中", never a fake URL).
 *   - Allowed and playable -> 200 with `{ status: "ready", url, expires }`, where
 *     `url` is the signed embed URL that bunny.net's edge stops serving after
 *     `expires`.
 *
 * The permanent embed URL and the signing key never reach the client.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
): Promise<NextResponse> {
  const { lessonId } = await params;

  const user = await getCurrentUser();

  let access: Awaited<ReturnType<typeof resolveLessonPlayback>>;
  try {
    access = await resolveLessonPlayback(user?.id ?? null, lessonId);
  } catch (err) {
    console.error(`playback resolve failed for lesson ${lessonId}:`, err);
    return NextResponse.json(
      { ok: false, error: "再生情報の取得に失敗しました。" },
      { status: 500 },
    );
  }

  if (!access.allowed) {
    if (access.reason === "not_found") {
      return NextResponse.json(
        { ok: false, error: "レッスンが見つかりません。" },
        { status: 404 },
      );
    }
    // forbidden: logged-out or non-purchaser of a paid lesson.
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN",
        error: "このレッスンを視聴する権限がありません。",
      },
      { status: 403 },
    );
  }

  if (access.playback.status === "ready") {
    return NextResponse.json({
      ok: true,
      status: "ready",
      url: access.playback.url,
      expires: access.playback.expires,
      expiresInSeconds: access.playback.expiresInSeconds,
    });
  }

  return NextResponse.json({
    ok: true,
    status: "unavailable",
    reason: access.playback.reason,
    message: access.playback.message,
  });
}
