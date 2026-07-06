"use client";

import { useActionState, useEffect, useRef } from "react";
import type { SimpleFormState } from "@/app/admin/courses/actions";

/**
 * Small reusable form for "add" and "rename" operations on sections/lessons.
 * Uses a server action via useActionState so the inline validation error
 * (e.g. empty name) is shown next to the field. When `resetOnSuccess` is set
 * (the "add" case) the input is cleared after a successful submit.
 */
export function InlineTextForm({
  action,
  hidden,
  name = "title",
  defaultValue = "",
  placeholder,
  submitLabel,
  resetOnSuccess = false,
  ariaLabel,
  size = "md",
}: {
  action: (prev: SimpleFormState, formData: FormData) => Promise<SimpleFormState>;
  hidden: Record<string, string>;
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  submitLabel: string;
  resetOnSuccess?: boolean;
  ariaLabel?: string;
  size?: "sm" | "md";
}) {
  const [state, formAction, pending] = useActionState<SimpleFormState, FormData>(
    action,
    { ok: false },
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const lastHandled = useRef(false);

  useEffect(() => {
    if (state.ok && resetOnSuccess && !lastHandled.current) {
      if (inputRef.current) inputRef.current.value = "";
      lastHandled.current = true;
    }
    if (!state.ok) {
      lastHandled.current = false;
    }
  }, [state, resetOnSuccess]);

  return (
    <form action={formAction} className="inline-form" noValidate>
      {Object.entries(hidden).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div className="inline-form__row">
        <input
          ref={inputRef}
          name={name}
          type="text"
          className={`input inline-form__input inline-form__input--${size}`}
          defaultValue={defaultValue}
          placeholder={placeholder}
          aria-label={ariaLabel ?? placeholder ?? submitLabel}
          aria-invalid={state.error ? true : undefined}
        />
        <button
          type="submit"
          className="button button--secondary button--sm"
          disabled={pending}
        >
          {pending ? "…" : submitLabel}
        </button>
      </div>
      {state.error ? (
        <p className="field__error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
