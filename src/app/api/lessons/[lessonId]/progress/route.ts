import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { resolveLessonAccess } from "@/lib/playback";
import {
  getLessonProgress,
  normalizePosition,
  saveLessonProgress,
} from "@/lib/progress";

/**
 * Watch-progress API for a lesson (Sprint 5).
 *
 *   GET  /api/lessons/[lessonId]/progress  -> { positionSeconds } for the viewer
 *   POST /api/lessons/[lessonId]/progress  -> upserts { positionSeconds }
 *
 * Both enforce the SAME access rule as playback (`resolveLessonAccess`): only a
 * logged-in viewer who may watch the lesson (free preview OR purchaser) can read
 * or write progress. Everyone else gets 403 — a stranger can neither read where
 * someone stopped nor forge progress. Writes are idempotent UPSERTs so the
 * player can save as often as it likes without creating duplicate rows.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorize(
  lessonId: string,
): Promise<
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "UNAUTHENTICATED", error: "ログインが必要です。" },
        { status: 401 },
      ),
    };
  }

  const access = await resolveLessonAccess(user.id, lessonId);
  if (!access.allowed) {
    const status = access.reason === "not_found" ? 404 : 403;
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: access.reason === "not_found" ? "NOT_FOUND" : "FORBIDDEN",
          error:
            access.reason === "not_found"
              ? "レッスンが見つかりません。"
              : "このレッスンの進捗を保存する権限がありません。",
        },
        { status },
      ),
    };
  }

  return { ok: true, userId: user.id };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
): Promise<NextResponse> {
  const { lessonId } = await params;
  const auth = await authorize(lessonId);
  if (!auth.ok) return auth.response;

  try {
    const positionSeconds = await getLessonProgress(auth.userId, lessonId);
    return NextResponse.json({ ok: true, positionSeconds });
  } catch (err) {
    console.error(`Failed to read progress for lesson ${lessonId}:`, err);
    return NextResponse.json(
      { ok: false, error: "進捗の取得に失敗しました。" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
): Promise<NextResponse> {
  const { lessonId } = await params;
  const auth = await authorize(lessonId);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "リクエスト本文が不正です。" },
      { status: 400 },
    );
  }

  const raw =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).positionSeconds
      : undefined;
  if (raw === undefined || raw === null) {
    return NextResponse.json(
      { ok: false, error: "positionSeconds は必須です。" },
      { status: 400 },
    );
  }

  const position = normalizePosition(raw);
  try {
    const saved = await saveLessonProgress(auth.userId, lessonId, position);
    return NextResponse.json({ ok: true, positionSeconds: saved });
  } catch (err) {
    console.error(`Failed to save progress for lesson ${lessonId}:`, err);
    return NextResponse.json(
      { ok: false, error: "進捗の保存に失敗しました。" },
      { status: 500 },
    );
  }
}
