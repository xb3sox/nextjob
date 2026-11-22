"use client";

import { useId } from "react";

import { Button } from "@workspace/ui-web/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui-web/dialog";
import { Icons } from "@workspace/ui-web/icons";

export interface FilmDialogText {
  readonly trigger: string;
  readonly title: string;
  readonly description: string;
  readonly transcriptTitle: string;
  /** What the film shows, one entry per beat. It has no sound. */
  readonly transcript: readonly string[];
  /** Shown only where the browser cannot play the video. */
  readonly unsupported: string;
}

const FILM_SRC = "/film/nextjob-how-it-works.mp4";
const FILM_POSTER = "/film/nextjob-how-it-works.jpg";

/**
 * The 30-second example film, in a dialog. The video is mounted only while the
 * dialog is open: nothing is downloaded until someone asks for it, nothing
 * autoplays, and closing it stops it. The film has no sound, so the text
 * transcript beside it is the alternative for people who cannot see it.
 */
export function FilmDialog({
  text,
  locale,
}: {
  readonly text: FilmDialogText;
  /** The page language: its captions are shown by default (English otherwise). */
  readonly locale: string;
}) {
  // Captions exist in these languages; any other page language gets English.
  const defaultLang = locale === "ar" || locale === "es" ? locale : "en";
  const transcriptId = useId();

  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="outline" size="sm" />}
      >
        <Icons.Play data-icon="inline-start" />
        {text.trigger}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        <video
          controls
          playsInline
          preload="none"
          poster={FILM_POSTER}
          aria-describedby={transcriptId}
          className="bg-muted aspect-video w-full rounded-lg border"
        >
          <source src={FILM_SRC} type="video/mp4" />
          <track
            kind="captions"
            srcLang="en"
            label="English"
            src="/film/captions-en.vtt"
            default={defaultLang === "en"}
          />
          <track
            kind="captions"
            srcLang="es"
            label="Español"
            src="/film/captions-es.vtt"
            default={defaultLang === "es"}
          />
          <track
            kind="captions"
            srcLang="ar"
            label="العربية"
            src="/film/captions-ar.vtt"
            default={defaultLang === "ar"}
          />
          {text.unsupported}
        </video>
        <div id={transcriptId} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{text.transcriptTitle}</h3>
          <ol className="text-muted-foreground flex list-decimal flex-col gap-1.5 ps-5 text-sm">
            {text.transcript.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </div>
      </DialogContent>
    </Dialog>
  );
}
