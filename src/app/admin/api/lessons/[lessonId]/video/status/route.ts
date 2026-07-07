import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { getLesson, updateLessonVideoStatus } from "@/lib/courses";
import {
  BunnyApiError,
  BunnyNotConfiguredError,
  getBunnyVideo,
  readBunnyConfig,
} from "@/lib/bunny";

/**
 * GET /admin/api/lessons/[lessonId]/video/status
 *
 * Polling endpoint used by the VideoUpload client while bunny.net transcodes a
 * freshly-uploaded video. It re-reads the live status from bunny.net, caches it
 * on the lesson, and returns the current video reference so the UI can flip from
 * "処理中" to "再生可能" and enable the preview player. Never fabricates a status.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
) {
  const user = await getCurrentUser();
  if (!isAdmin(user)) {
    return NextResponse.json(
      { ok: false, error: "管理者権限が必要です。" },
      { status: 403 },
    );
  }

  const { lessonId } = await params;
  const lesson = await getLesson(lessonId);
  if (!lesson) {
    return NextResponse.json(
      { ok: false, error: "レッスンが見つかりませんでした。" },
      { status: 404 },
    );
  }

  // No video attached yet — nothing to poll.
  if (!lesson.bunnyVideoGuid) {
    return NextResponse.json({
      ok: true,
      video: {
        guid: null,
        libraryId: null,
        status: null,
        length: null,
      },
    });
  }

  const { config } = readBunnyConfig();
  if (!config) {
    // Return the last-known cached state instead of failing the poll loop.
    return NextResponse.json({
      ok: true,
      video: {
        guid: lesson.bunnyVideoGuid,
        libraryId: lesson.bunnyLibraryId,
        status: lesson.videoStatus,
        length: lesson.videoLength,
      },
    });
  }

  try {
    const fresh = await getBunnyVideo(lesson.bunnyVideoGuid);
    // Persist the refreshed status so a later page load reflects reality.
    if (
      fresh.status !== lesson.videoStatus ||
      fresh.length !== lesson.videoLength
    ) {
      await updateLessonVideoStatus(lessonId, fresh.status, fresh.length);
    }
    return NextResponse.json({
      ok: true,
      video: {
        guid: lesson.bunnyVideoGuid,
        libraryId: lesson.bunnyLibraryId,
        status: fresh.status,
        length: fresh.length,
      },
    });
  } catch (err) {
    if (err instanceof BunnyNotConfiguredError || err instanceof BunnyApiError) {
      // Transient / config issue: hand back the cached state, keep the UI alive.
      return NextResponse.json({
        ok: true,
        video: {
          guid: lesson.bunnyVideoGuid,
          libraryId: lesson.bunnyLibraryId,
          status: lesson.videoStatus,
          length: lesson.videoLength,
        },
      });
    }
    console.error("Video status poll failed:", err);
    return NextResponse.json(
      { ok: false, error: "動画ステータスの取得に失敗しました。" },
      { status: 500 },
    );
  }
}
