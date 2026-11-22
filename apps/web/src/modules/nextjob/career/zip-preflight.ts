/**
 * A Word file is a zip, and a zip can declare it expands a thousand-fold (a
 * "zip bomb"). Reading the declared sizes from the central directory costs
 * almost nothing and catches such a file before the parser inflates it. A file
 * that lies about its sizes is not caught here (the zip reader checks them
 * while inflating); the damage is then limited to the person's own tab.
 */

/** Far more than a resume with photos; far less than a bomb. */
export const MAX_UNCOMPRESSED_BYTES = 100_000_000;

/** A resume .docx has a few dozen parts. */
export const MAX_ZIP_ENTRIES = 2_000;

export type ZipCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "tooLarge" | "unreadable" };

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const END_RECORD_MIN_BYTES = 22;
/** The end record is followed by a comment of at most 65535 bytes. */
const END_RECORD_SEARCH_BYTES = END_RECORD_MIN_BYTES + 65_535;
const ENTRY_HEADER_BYTES = 46;
const ZIP64_MARKER = 0xffffffff;

const findEndRecord = (view: DataView): number => {
  const lowest = Math.max(0, view.byteLength - END_RECORD_SEARCH_BYTES);
  for (let i = view.byteLength - END_RECORD_MIN_BYTES; i >= lowest; i--) {
    if (view.getUint32(i, true) === END_OF_CENTRAL_DIRECTORY) return i;
  }
  return -1;
};

export const checkZipExpansion = (data: ArrayBufferLike): ZipCheck => {
  if (data.byteLength < END_RECORD_MIN_BYTES) {
    return { ok: false, reason: "unreadable" };
  }
  const view = new DataView(data);
  const end = findEndRecord(view);
  if (end === -1) return { ok: false, reason: "unreadable" };

  const entryCount = view.getUint16(end + 10, true);
  const centralOffset = view.getUint32(end + 16, true);
  // A resume never needs zip64; refusing it also keeps the size arithmetic
  // below within 32 bits.
  if (entryCount === 0xffff || centralOffset === ZIP64_MARKER) {
    return { ok: false, reason: "tooLarge" };
  }
  if (entryCount > MAX_ZIP_ENTRIES) return { ok: false, reason: "tooLarge" };

  let total = 0;
  let cursor = centralOffset;
  for (let entry = 0; entry < entryCount; entry++) {
    if (
      cursor + ENTRY_HEADER_BYTES > view.byteLength ||
      view.getUint32(cursor, true) !== CENTRAL_DIRECTORY_ENTRY
    ) {
      return { ok: false, reason: "unreadable" };
    }
    const uncompressed = view.getUint32(cursor + 24, true);
    if (uncompressed === ZIP64_MARKER) return { ok: false, reason: "tooLarge" };
    total += uncompressed;
    if (total > MAX_UNCOMPRESSED_BYTES)
      return { ok: false, reason: "tooLarge" };

    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    cursor += ENTRY_HEADER_BYTES + nameLength + extraLength + commentLength;
  }
  return { ok: true };
};
