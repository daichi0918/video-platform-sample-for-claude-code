"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Per-lesson video upload + preview against bunny.net Stream.
 *
 * Flow (all real, no mocks):
 *   1. The chosen file is POSTed (multipart) to our own route
 *      `/admin/api/lessons/[id]/video` via XMLHttpRequest so we can show a real
 *      upload progress bar (browser -> server bytes).
 *   2. That route creates the video object in bunny.net, uploads the bytes, and
 *      saves the returned GUID on the lesson.
 *   3. We then poll the status route until bunny finishes transcoding, and embed
 *      the bunny.net iframe player for preview.
 *
 * When bunny.net is not configured the route responds with a clear error, which
 * is surfaced here — the UI never fakes a successful upload.
 */

interface VideoState {
  guid: string | null;
  libraryId: string | null;
  status: number | null;
  length: number | null;
}

function statusLabel(status: number | null): {
  label: string;
  playable: boolean;
  failed: boolean;
} {
  switch (status) {
    case 0:
    case 1:
    case 2:
    case 3:
    case 7:
      return { label: "処理中", playable: false, failed: false };
    case 4:
    case 8:
      return { label: "再生可能", playable: true, failed: false };
    case 5:
    case 6:
      return { label: "エラー", playable: false, failed: true };
    default:
      return { label: "未アップロード", playable: false, failed: false };
  }
}

function embedUrl(video: VideoState): string | null {
  if (!video.guid || !video.libraryId) return null;
  return `https://iframe.mediadelivery.net/embed/${video.libraryId}/${video.guid}?autoplay=false&preload=true`;
}

export function VideoUpload({
  lessonId,
  bunnyConfigured,
  initial,
}: {
  lessonId: string;
  bunnyConfigured: boolean;
  initial: VideoState;
}) {
  const [video, setVideo] = useState<VideoState>(initial);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"idle" | "sending" | "processing">("idle");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Poll bunny status while a video exists but is not yet playable/failed.
  useEffect(() => {
    const info = statusLabel(video.status);
    const shouldPoll = !!video.guid && !info.playable && !info.failed;

    if (!shouldPoll) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    if (pollRef.current) return; // already polling

    let attempts = 0;
    pollRef.current = setInterval(async () => {
      attempts += 1;
      try {
        const res = await fetch(
          `/admin/api/lessons/${lessonId}/video/status`,
          { cache: "no-store" },
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.video) {
            setVideo((prev) => ({ ...prev, ...data.video }));
          }
        }
      } catch {
        // transient network error while polling — keep trying
      }
      // Stop after ~5 minutes to avoid polling forever.
      if (attempts >= 75 && pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }, 4000);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [video.guid, video.status, lessonId]);

  function handleUpload() {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("動画ファイルを選択してください。");
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(0);
    setPhase("sending");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("title", file.name);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/admin/api/lessons/${lessonId}/video`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setProgress(Math.round((event.loaded / event.total) * 100));
        if (event.loaded >= event.total) {
          setPhase("processing");
        }
      }
    };

    xhr.onload = () => {
      setUploading(false);
      setPhase("idle");
      let payload: {
        ok?: boolean;
        error?: string;
        video?: VideoState;
      } | null = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.ok && payload.video) {
        setVideo(payload.video);
        if (inputRef.current) inputRef.current.value = "";
      } else {
        setError(
          payload?.error ??
            `アップロードに失敗しました (HTTP ${xhr.status})。`,
        );
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setPhase("idle");
      setError("アップロード中に通信エラーが発生しました。");
    };

    xhr.send(formData);
  }

  const info = statusLabel(video.status);
  const src = embedUrl(video);

  return (
    <div className="video-upload">
      {!bunnyConfigured ? (
        <p className="video-upload__notice" role="note">
          bunny.net（Stream）が未設定です。
          <code>BUNNY_STREAM_LIBRARY_ID</code> /{" "}
          <code>BUNNY_STREAM_API_KEY</code> /{" "}
          <code>BUNNY_STREAM_CDN_HOSTNAME</code>{" "}
          を設定するとアップロードと再生が有効になります。
        </p>
      ) : null}

      {src ? (
        <div className="video-upload__preview">
          <div className="video-embed">
            <iframe
              src={src}
              title="レッスン動画プレビュー"
              loading="lazy"
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      ) : null}

      <div className="video-upload__meta">
        <span
          className={`video-status video-status--${
            info.failed ? "error" : info.playable ? "ready" : video.guid ? "processing" : "empty"
          }`}
        >
          {info.label}
        </span>
        {video.guid ? (
          <span className="video-upload__guid mono" title="bunny.net video GUID">
            GUID: {video.guid}
          </span>
        ) : null}
      </div>

      <div className="video-upload__controls">
        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          className="video-upload__file"
          disabled={uploading}
        />
        <button
          type="button"
          className="button button--secondary button--sm"
          onClick={handleUpload}
          disabled={uploading}
        >
          {uploading
            ? phase === "processing"
              ? "サーバー処理中…"
              : "アップロード中…"
            : video.guid
              ? "動画を差し替える"
              : "動画をアップロード"}
        </button>
      </div>

      {uploading ? (
        <div className="video-upload__progress" aria-live="polite">
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${phase === "processing" ? 100 : progress}%` }}
            />
          </div>
          <span className="progress-label mono">
            {phase === "processing"
              ? "サーバーが bunny.net に転送中…"
              : `アップロード中 ${progress}%`}
          </span>
        </div>
      ) : null}

      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
