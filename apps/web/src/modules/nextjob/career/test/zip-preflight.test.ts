// @vitest-environment node
import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import {
  checkZipExpansion,
  MAX_UNCOMPRESSED_BYTES,
  MAX_ZIP_ENTRIES,
} from "../zip-preflight";

const makeZip = async (names: readonly string[]): Promise<Uint8Array> => {
  const zip = new JSZip();
  for (const name of names) zip.file(name, `content of ${name}`);
  return zip.generateAsync({ type: "uint8array" });
};

/** Overwrite the uncompressed size the first central-directory entry declares. */
const declareUncompressedSize = (zip: Uint8Array, size: number): Uint8Array => {
  const copy = zip.slice();
  const view = new DataView(copy.buffer);
  for (let i = copy.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const centralOffset = view.getUint32(i + 16, true);
      // 0x02014b50 entry header; uncompressed size is at +24.
      view.setUint32(centralOffset + 24, size, true);
      return copy;
    }
  }
  throw new Error("no end-of-central-directory record");
};

describe("checkZipExpansion", () => {
  it("accepts an ordinary archive", async () => {
    const zip = await makeZip(["a.xml", "b.xml"]);
    expect(checkZipExpansion(zip.buffer)).toEqual({ ok: true });
  });

  it("rejects an archive that declares it expands beyond the cap", async () => {
    const zip = await makeZip(["a.xml"]);
    const bomb = declareUncompressedSize(zip, MAX_UNCOMPRESSED_BYTES + 1);
    expect(checkZipExpansion(bomb.buffer)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("allows an archive right at the cap", async () => {
    const zip = await makeZip(["a.xml"]);
    const edge = declareUncompressedSize(zip, MAX_UNCOMPRESSED_BYTES);
    expect(checkZipExpansion(edge.buffer)).toEqual({ ok: true });
  });

  it("rejects an archive with an absurd number of entries", async () => {
    const names = Array.from(
      { length: MAX_ZIP_ENTRIES + 1 },
      (_, index) => `f${index}.xml`,
    );
    const zip = await makeZip(names);
    expect(checkZipExpansion(zip.buffer)).toEqual({
      ok: false,
      reason: "tooLarge",
    });
  });

  it("calls anything that is not a zip unreadable", () => {
    const junk = new TextEncoder().encode("not a zip at all").buffer;
    expect(checkZipExpansion(junk)).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });
});
