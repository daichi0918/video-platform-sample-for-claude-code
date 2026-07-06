import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { attachLessonVideo, getLesson } from "@/lib/courses";
import {
  BunnyApiError,
  BunnyNotConfiguredError,
  createBunnyVideo,
  getBunnyVideo,
  readBunnyConfig,
  uploadBunnyVideo,
} from "@/lib/bunny";

/**
 * POST /admin/api/lessons/[lessonId]/video
 *
 * Receives a multipart video file, uploads it to bunny.net Stream, and attaches
 * the resulting video to the lesson. This is a real integration: it creates the
 * video object, PUTs the bytes, and reads back the transcode status. If bunny.net
 * is not configured it returns a clear 503 with a message (never a fake success).
 */
export async function POST(
  request: Request,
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

  const { config, missing } = readBunnyConfig();
  if (!config) {
    return NextResponse.json(
      {
        ok: false,
        code: "BUNNY_NOT_CONFIGURED",
        error: `bunny.net（Stream）が未設定です。未設定の変数: ${missing.join(", ")}。.env に設定してください。`,
      },
      { status: 503 },
    );
  }

  let file: File | null = null;
  let title = lesson.title;
  try {
    const formData = await request.formData();
    const maybeFile = formData.get("file");
    if (maybeFile instanceof File) {
      file = maybeFile;
    }
    const maybeTitle = formData.get("title");
    if (typeof maybeTitle === "string" && maybeTitle.trim()) {
      title = maybeTitle.trim();
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "アップロードデータの読み取りに失敗しました。" },
      { status: 400 },
    );
  }

  if (!file || file.size === 0) {
    return NextResponse.json(
      { ok: false, error: "動画ファイルが指定されていません。" },
      { status: 400 },
    );
  }

  try {
    // 1. Create the video object in the Stream library.
    const created = await createBunnyVideo(title);

    // 2. Upload the binary to it.
    const bytes = new Uint8Array(await file.arrayBuffer());
    await uploadBunnyVideo(created.guid, bytes);

    // 3. Read back the current status/length.
    let status: number | null = created.status;
    let length: number | null = created.length;
    try {
      const fresh = await getBunnyVideo(created.guid);
      status = fresh.status;
      length = fresh.length;
    } catch {
      // Non-fatal: the video is uploaded; status will resolve via polling.
    }

    // 4. Persist the reference on the lesson.
    await attachLessonVideo(lessonId, {
      guid: created.guid,
      libraryId: config.libraryId,
      status,
      length,
    });

    return NextResponse.json({
      ok: true,
      video: {
        guid: created.guid,
        libraryId: config.libraryId,
        status,
        length,
      },
    });
  } catch (err) {
    if (err instanceof BunnyNotConfiguredError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: 503 },
      );
    }
    if (err instanceof BunnyApiError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: 502 },
      );
    }
    console.error("Video upload failed:", err);
    return NextResponse.json(
      { ok: false, error: "動画アップロード中にエラーが発生しました。" },
      { status: 500 },
    );
  }
}
