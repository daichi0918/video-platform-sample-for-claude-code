"use client";

import { useActionState } from "react";
import type { CourseFormState } from "@/app/admin/courses/actions";

/**
 * Create / edit form for a course. Validation is authoritative on the server
 * (validateCourseInput); this form renders the server-returned field errors and
 * keeps the user's input on error. The price field is a text input (not
 * type=number) on purpose so a non-numeric value actually reaches the server and
 * exercises the "価格が数値でない" validation path.
 */
export function CourseForm({
  mode,
  action,
  courseId,
  initial,
}: {
  mode: "create" | "edit";
  action: (
    prev: CourseFormState,
    formData: FormData,
  ) => Promise<CourseFormState>;
  courseId?: string;
  initial: {
    title: string;
    description: string;
    price: string;
    published: boolean;
  };
}) {
  const initialState: CourseFormState = {
    ok: false,
    errors: {},
    values: initial,
  };
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="course-form" noValidate>
      {mode === "edit" && courseId ? (
        <input type="hidden" name="courseId" value={courseId} />
      ) : null}

      <div className="field">
        <label className="field__label" htmlFor="course-title">
          タイトル <span className="field__required">必須</span>
        </label>
        <input
          id="course-title"
          name="title"
          type="text"
          className="input"
          defaultValue={state.values.title}
          placeholder="例: はじめての TypeScript"
          aria-invalid={state.errors.title ? true : undefined}
          aria-describedby={state.errors.title ? "err-title" : undefined}
        />
        {state.errors.title ? (
          <p id="err-title" className="field__error" role="alert">
            {state.errors.title}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field__label" htmlFor="course-description">
          説明
        </label>
        <textarea
          id="course-description"
          name="description"
          className="input textarea"
          rows={4}
          defaultValue={state.values.description}
          placeholder="このコースで学べる内容を記述します。"
          aria-invalid={state.errors.description ? true : undefined}
          aria-describedby={
            state.errors.description ? "err-description" : undefined
          }
        />
        {state.errors.description ? (
          <p id="err-description" className="field__error" role="alert">
            {state.errors.description}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field__label" htmlFor="course-price">
          価格 (JPY) <span className="field__required">必須</span>
        </label>
        <div className="input-affix">
          <span className="input-affix__prefix">&yen;</span>
          <input
            id="course-price"
            name="price"
            type="text"
            inputMode="numeric"
            className="input input-affix__input"
            defaultValue={state.values.price}
            placeholder="3000"
            aria-invalid={state.errors.price ? true : undefined}
            aria-describedby={state.errors.price ? "err-price" : undefined}
          />
        </div>
        <p className="field__hint">0以上の半角数字（整数）。無料の場合は 0。</p>
        {state.errors.price ? (
          <p id="err-price" className="field__error" role="alert">
            {state.errors.price}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="checkbox">
          <input
            type="checkbox"
            name="published"
            defaultChecked={state.values.published}
          />
          <span>公開する（受講者向けの一覧に表示）</span>
        </label>
      </div>

      {state.ok && state.message ? (
        <p className="form-success" role="status">
          {state.message}
        </p>
      ) : null}

      <div className="course-form__actions">
        <button type="submit" className="button button--primary" disabled={pending}>
          {pending
            ? "保存中…"
            : mode === "create"
              ? "コースを作成"
              : "変更を保存"}
        </button>
      </div>
    </form>
  );
}
