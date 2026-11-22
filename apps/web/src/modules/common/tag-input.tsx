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

export interface TagPlan {
  /** The list after adding what fits. Values already in it are never changed. */
  readonly next: string[];
  /** Entries that were not added because of a limit (never silently cut). */
  readonly rejected: string[];
}

/**
 * Adds whatever `raw` holds: trimmed, single-spaced, unique without regard to
 * case. An entry that is too long, or that no longer fits in the list, is
 * reported in `rejected` rather than shortened or dropped without a word.
 */
export const planTags = (current: readonly string[], raw: string): TagPlan => {
  const next = [...current];
  const rejected: string[] = [];
  const seen = new Set(next.map((tag) => tag.toLowerCase()));

  for (const part of raw.split(SEPARATORS)) {
    const tag = part.replace(/\s+/g, " ").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    if (tag.length > MAX_TAG_LENGTH || next.length >= MAX_TAGS) {
      rejected.push(tag);
      continue;
    }
    seen.add(tag.toLowerCase());
    next.push(tag);
  }
  return { next, rejected };
};

export const addTags = (current: readonly string[], raw: string): string[] =>
  planTags(current, raw).next;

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
  const [isRejected, setIsRejected] = useState(false);
  // The reminder is only useful while there is text waiting to be added, so
  // four of these fields in one form do not repeat it four times at rest.
  const hasDraft = draft.trim() !== "";

  function commit(raw: string) {
    const { next, rejected } = planTags(value, raw);
    if (next.length > value.length) {
      onChange(next);
      setAnnouncement(
        t("tagInputAdded", { tag: next.slice(value.length).join(", ") }),
      );
    }
    // What could not be added stays in the field, with the reason, so
    // nothing the person typed is lost.
    setIsRejected(rejected.length > 0);
    setDraft(rejected.join("; "));
  }

  // By position: identical values can already exist in saved data, and
  // removing one chip must not remove the others.
  function remove(index: number) {
    const tag = value[index];
    if (tag === undefined) return;
    onChange(value.filter((_, position) => position !== index));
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
      remove(value.length - 1);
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
          {value.map((tag, index) => (
            <li key={`${index}:${tag}`}>
              <Badge variant="secondary" className="gap-1 ps-2 pe-1">
                {tag}
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t("tagInputRemove", { tag })}
                  className="hover:bg-foreground/10 focus-visible:ring-ring rounded-sm p-0.5 focus-visible:ring-2 focus-visible:outline-none"
                  onClick={() => remove(index)}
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
        maxLength={MAX_TAG_LENGTH}
        aria-describedby={hasDraft ? `${id}-hint` : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setIsRejected(false);
        }}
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
      {isRejected ? (
        <p role="status" className="text-destructive text-xs">
          {t("tagInputRejected", { length: MAX_TAG_LENGTH, max: MAX_TAGS })}
        </p>
      ) : null}
    </div>
  );
}
