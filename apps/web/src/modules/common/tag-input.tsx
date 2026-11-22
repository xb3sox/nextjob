"use client";

import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";

export const MAX_TAGS = 30;
export const MAX_TAG_LENGTH = 80;

// Only a new line or a semicolon separates entries. A comma does not: places
// ("Riyadh, Saudi Arabia") and company names ("Acme, Inc.") contain them, and
// splitting on one silently turns a single entry into two.
const SEPARATORS = /[\n;]+/;

/**
 * The list after adding whatever `raw` holds: trimmed, single-spaced, unique
 * without regard to case, and within the count and length limits.
 */
export const addTags = (current: readonly string[], raw: string): string[] => {
  const next = [...current];
  const seen = new Set(next.map((tag) => tag.toLowerCase()));

  for (const part of raw.split(SEPARATORS)) {
    if (next.length >= MAX_TAGS) break;
    const tag = part
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TAG_LENGTH)
      .trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    next.push(tag);
  }
  return next;
};

interface TagInputProps {
  readonly id: string;
  readonly value: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly placeholder?: string;
  /** Names the chip list for screen readers (usually the field label). */
  readonly listLabel: string;
  readonly disabled?: boolean;
}

/**
 * A list of short values, shown as removable chips with a field to add more.
 * Enter or leaving the field adds what was typed as one entry, Backspace in
 * an empty field removes the last, and a comma stays part of the entry.
 */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  listLabel,
  disabled,
}: TagInputProps) {
  const { t } = useTranslation("common");
  const [draft, setDraft] = useState("");
  const [announcement, setAnnouncement] = useState("");
  // The reminder is only useful while there is text waiting to be added, so
  // four of these fields in one form do not repeat it four times at rest.
  const hasDraft = draft.trim() !== "";

  function commit(raw: string) {
    const next = addTags(value, raw);
    if (next.length > value.length) {
      onChange(next);
      setAnnouncement(
        t("tagInputAdded", { tag: next.slice(value.length).join(", ") }),
      );
    }
    setDraft("");
  }

  function remove(tag: string) {
    onChange(value.filter((item) => item !== tag));
    setAnnouncement(t("tagInputRemoved", { tag }));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    // Enter confirms an input method's candidate while composing (Japanese,
    // Chinese); it must not also add an entry.
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      // Without this Enter would submit the surrounding form.
      event.preventDefault();
      commit(draft);
      return;
    }
    if (event.key === "Backspace" && draft === "" && value.length > 0) {
      remove(value.at(-1) ?? "");
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (SEPARATORS.test(text)) {
      event.preventDefault();
      commit(draft + text);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 ? (
        <ul aria-label={listLabel} className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <li key={tag}>
              <Badge variant="secondary" className="gap-1 ps-2 pe-1">
                {tag}
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t("tagInputRemove", { tag })}
                  className="hover:bg-foreground/10 focus-visible:ring-ring rounded-sm p-0.5 focus-visible:ring-2 focus-visible:outline-none"
                  onClick={() => remove(tag)}
                >
                  <Icons.X className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <Input
        id={id}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        aria-describedby={hasDraft ? `${id}-hint` : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={() => commit(draft)}
      />
      {hasDraft ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {t("tagInputHint")}
        </p>
      ) : null}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
