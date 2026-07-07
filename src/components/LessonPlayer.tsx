"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Protected lesson player (Sprint 5). Client component.
 *
 * Renders the time-limited signed iframe embed and owns three responsibilities:
 *
 *   1. Resume — on load it seeks the video to the viewer's saved position
 *      ("続きから") using the Player.js protocol, and surfaces that position in
 *      the DOM so the resume state is observable even without a real video.
 *   2. Progress — it listens to the player's `timeupdate` events and persists the
 *      position (throttled, plus on pause / page-hide) to the progress API, which
 *      UPSERTs one row per (user, lesson).
 *   3. Resilience — a missing/loading-failed video or an `unavailable` playback
 *      state renders a clear message with a 再試行 (retry) control that re-requests
 *      a fresh signed URL from the server; the page never crashes.
 *
 * The signed URL is minted server-side after an entitlement check; this
 * component only ever receives an already-authorized, time-limited URL.
 */

type PlaybackReady = {
  status: "ready";
  url: string;
  expires: number;
  expiresInSeconds: number;
};

type PlaybackUnavailable = {
  status: "unavailable";
  reason: string;
  message: string;
};

export type LessonPlaybackProp = PlaybackReady | PlaybackUnavailable;

interface LessonPlayerProps {
  lessonId: string;
  lessonTitle: string;
  initialPlayback: LessonPlaybackProp;
  initialPositionSeconds: number;
  videoLength: number | null;
}

/** Save at most this often while the video is playing. */
const SAVE_INTERVAL_MS = 5000;

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "*";
  }
}

export default function LessonPlayer({
  lessonId,
  lessonTitle,
  initialPlayback,
  initialPositionSeconds,
  videoLength,
}: LessonPlayerProps) {
  const [playback, setPlayback] = useState<LessonPlaybackProp>(initialPlayback);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [savedPosition, setSavedPosition] = useState(
    Math.max(0, Math.floor(initialPositionSeconds)),
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  // Latest known playback position reported by the player.
  const positionRef = useRef(savedPosition);
  const lastSavedRef = useRef(savedPosition);
  const lastSaveAtRef = useRef(0);
  // Whether we have already seeked to the resume point for this mount.
  const resumedRef = useRef(false);
  const listenerId = useRef(
    `progress-${Math.random().toString(36).slice(2)}`,
  ).current;

  // --- persist progress ---------------------------------------------------
  const persist = useCallback(
    (seconds: number, opts: { beacon?: boolean } = {}) => {
      const position = Math.max(0, Math.floor(seconds));
      // Skip no-op saves.
      if (position === lastSavedRef.current) return;
      lastSavedRef.current = position;
      lastSaveAtRef.current = Date.now();

      const url = `/api/lessons/${encodeURIComponent(lessonId)}/progress`;
      const payload = JSON.stringify({ positionSeconds: position });

      if (opts.beacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
        try {
          navigator.sendBeacon(
            url,
            new Blob([payload], { type: "application/json" }),
          );
          setSavedPosition(position);
          return;
        } catch {
          // fall through to fetch
        }
      }

      void fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: opts.beacon === true,
      })
        .then((res) => {
          if (res.ok) setSavedPosition(position);
        })
        .catch(() => {
          // Network hiccup: allow a later save to retry this position.
          lastSavedRef.current = -1;
        });
    },
    [lessonId],
  );

  // --- Player.js messaging ------------------------------------------------
  const postToPlayer = useCallback(
    (method: string, value?: unknown) => {
      const frame = iframeRef.current;
      if (!frame?.contentWindow) return;
      const message = JSON.stringify({
        context: "player.js",
        version: "1.0",
        method,
        value,
        listener: listenerId,
      });
      frame.contentWindow.postMessage(
        message,
        playback.status === "ready" ? originOf(playback.url) : "*",
      );
    },
    [listenerId, playback],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      postToPlayer("setCurrentTime", seconds);
      positionRef.current = Math.max(0, Math.floor(seconds));
    },
    [postToPlayer],
  );

  // Subscribe to the player and drive resume + progress once it is ready.
  useEffect(() => {
    if (playback.status !== "ready") return;
    resumedRef.current = false;

    const subscribe = () => {
      postToPlayer("addEventListener", "ready");
      postToPlayer("addEventListener", "timeupdate");
      postToPlayer("addEventListener", "pause");
      postToPlayer("addEventListener", "ended");
    };

    const handleReady = () => {
      if (!resumedRef.current && savedPosition > 0) {
        resumedRef.current = true;
        seekTo(savedPosition);
      }
    };

    const onMessage = (event: MessageEvent) => {
      // Only trust messages from the embed's origin.
      if (playback.status === "ready" && event.origin !== originOf(playback.url)) {
        return;
      }
      let data: unknown = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== "object") return;
      const msg = data as {
        context?: string;
        event?: string;
        method?: string;
        value?: unknown;
        data?: unknown;
      };
      if (msg.context !== "player.js") return;

      const name = msg.event ?? msg.method;
      const payload = (msg.data ?? msg.value) as
        | { seconds?: number; duration?: number }
        | number
        | undefined;

      if (name === "ready") {
        handleReady();
        return;
      }
      if (name === "timeupdate") {
        const seconds =
          typeof payload === "number" ? payload : payload?.seconds ?? 0;
        positionRef.current = seconds;
        if (Date.now() - lastSaveAtRef.current >= SAVE_INTERVAL_MS) {
          persist(seconds);
        }
        return;
      }
      if (name === "pause" || name === "ended") {
        persist(positionRef.current);
      }
    };

    window.addEventListener("message", onMessage);
    // The embed may already be ready before our listener attaches; ask again
    // shortly after mount so we don't miss the initial "ready".
    const t = setTimeout(subscribe, 300);
    subscribe();

    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, savedPosition, persist, postToPlayer, seekTo]);

  // Save on tab-hide / navigation so the last position is never lost.
  useEffect(() => {
    if (playback.status !== "ready") return;
    const flush = () => persist(positionRef.current, { beacon: true });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [playback, persist]);

  // --- retry (re-request a fresh signed URL) ------------------------------
  const retry = useCallback(async () => {
    setRetrying(true);
    setLoadFailed(false);
    try {
      const res = await fetch(
        `/api/lessons/${encodeURIComponent(lessonId)}/playback`,
        { cache: "no-store" },
      );
      const body = (await res.json()) as
        | (PlaybackReady & { ok: true })
        | (PlaybackUnavailable & { ok: true })
        | { ok: false; error?: string };
      if (res.status === 403) {
        setPlayback({
          status: "unavailable",
          reason: "forbidden",
          message: "このレッスンを視聴する権限がありません。",
        });
      } else if ("status" in body && body.status === "ready") {
        setPlayback({
          status: "ready",
          url: body.url,
          expires: body.expires,
          expiresInSeconds: body.expiresInSeconds,
        });
        resumedRef.current = false;
      } else if ("status" in body && body.status === "unavailable") {
        setPlayback({
          status: "unavailable",
          reason: body.reason,
          message: body.message,
        });
      } else {
        setPlayback({
          status: "unavailable",
          reason: "error",
          message:
            ("error" in body && body.error) ||
            "動画を読み込めませんでした。時間をおいて再度お試しください。",
        });
      }
    } catch {
      setPlayback({
        status: "unavailable",
        reason: "network",
        message:
          "通信に失敗しました。ネットワークを確認して再度お試しください。",
      });
    } finally {
      setRetrying(false);
    }
  }, [lessonId]);

  const resumeLabel =
    savedPosition > 0 ? `${formatClock(savedPosition)} から再開` : null;
  const durationLabel = videoLength ? formatClock(videoLength) : null;

  return (
    <div
      className="lesson-player__stage"
      data-testid="lesson-player"
      data-lesson-id={lessonId}
    >
      {/* Always-present, observable progress state (used by resume + tests). */}
      <span
        hidden
        data-testid="lesson-progress-state"
        data-lesson-id={lessonId}
        data-position-seconds={savedPosition}
      />

      {/* Resume indicator — shown whenever there is saved progress, regardless of
          whether the video itself is currently playable, so "続きから" is
          observable even when bunny.net is not configured. */}
      {resumeLabel ? (
        <div
          className="lesson-player__resume"
          data-testid="resume-banner"
          data-position-seconds={savedPosition}
        >
          <span className="lesson-player__resume-icon" aria-hidden="true">
            ⏵
          </span>
          <span>
            前回の続き（<strong>{formatClock(savedPosition)}</strong>
            ）から再生します
          </span>
          {playback.status === "ready" && !loadFailed ? (
            <>
              <button
                type="button"
                className="button button--secondary button--sm"
                data-testid="resume-button"
                onClick={() => seekTo(savedPosition)}
              >
                続きから再生
              </button>
              <button
                type="button"
                className="button button--ghost button--sm"
                data-testid="restart-button"
                onClick={() => {
                  seekTo(0);
                  persist(0);
                  setSavedPosition(0);
                }}
              >
                最初から見る
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {playback.status === "ready" && !loadFailed ? (
        <>
          <div className="video-embed" data-testid="player-video">
            <iframe
              ref={iframeRef}
              key={playback.url}
              src={playback.url}
              title={`${lessonTitle} の動画`}
              loading="lazy"
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              onError={() => setLoadFailed(true)}
            />
          </div>

          <div className="lesson-player__bar">
            {!resumeLabel ? (
              <p className="lesson-player__hint muted" data-testid="no-resume">
                視聴を始めると、続きから再生できるように進捗が保存されます。
              </p>
            ) : (
              <span />
            )}

            <button
              type="button"
              className="button button--ghost button--sm lesson-player__reload"
              data-testid="player-reload"
              onClick={retry}
              disabled={retrying}
            >
              {retrying ? "読み込み中…" : "動画を再読み込み"}
            </button>
          </div>

          {durationLabel ? (
            <p className="mono muted lesson-player__meta">
              動画の長さ: {durationLabel}
            </p>
          ) : null}
        </>
      ) : (
        <div
          className="lesson-state lesson-state--error"
          role="alert"
          data-testid="player-error"
          data-reason={
            playback.status === "unavailable" ? playback.reason : "load_failed"
          }
        >
          <span className="lesson-state__badge mono">動画を再生できません</span>
          <p className="lesson-state__title">動画を読み込めませんでした</p>
          <p className="muted">
            {loadFailed && playback.status === "ready"
              ? "動画プレイヤーの読み込みに失敗しました。再試行してください。"
              : playback.status === "unavailable"
                ? playback.message
                : "動画を再生できませんでした。"}
          </p>
          <button
            type="button"
            className="button button--primary"
            data-testid="player-retry"
            onClick={retry}
            disabled={retrying}
          >
            {retrying ? "再試行中…" : "再試行"}
          </button>
        </div>
      )}
    </div>
  );
}
