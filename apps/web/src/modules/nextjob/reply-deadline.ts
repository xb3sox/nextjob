const day = 86_400_000;

function wallClockFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

function wallClockAt(formatter: Intl.DateTimeFormat, timestamp: number) {
  const parts = Object.fromEntries(
    formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]),
  );
  return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

/** The civil date and minute to display in a datetime-local field. */
export function deadlineInput(at: string, timeZone: string): string {
  return wallClockAt(wallClockFormatter(timeZone), Date.parse(at)).slice(0, 16);
}

/** A gap has zero instants; a repeated minute has two, in chronological order. */
export function deadlineInstants(
  localMinute: string,
  timeZone: string,
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localMinute)) return [];
  const wallClock = `${localMinute}:00`;
  const nominal = Date.parse(`${wallClock}Z`);
  if (!Number.isFinite(nominal)) return [];
  const formatter = wallClockFormatter(timeZone);
  // Sample both sides of an offset transition. Round-tripping each candidate
  // also handles half-hour changes and an entire skipped local date.
  const candidates = new Set<number>();
  for (const sample of [nominal - day, nominal, nominal + day]) {
    const offset = Date.parse(`${wallClockAt(formatter, sample)}Z`) - sample;
    const instant = nominal - offset;
    if (wallClockAt(formatter, instant) === wallClock) candidates.add(instant);
  }
  return [...candidates]
    .sort((a, b) => a - b)
    .map((instant) => new Date(instant).toISOString());
}
