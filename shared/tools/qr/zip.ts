/**
 * A ZIP file written without compression ("stored"), for downloading many QR codes at once.
 * PNG files are already compressed, and SVG files of QR codes are small, so storing is enough.
 * No DOM here.
 */

let table: Uint32Array | null = null;

/** CRC-32 as ZIP, PNG and Gzip use it. */
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Uint8Array };

/**
 * The bytes of a ZIP archive holding `files`, in order. Names are stored as UTF-8 (general purpose
 * bit 11). `when` is the modification time written for every file, in local time as ZIP has it.
 */
export function zipStore(files: ZipEntry[], when = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const names = files.map((f) => encoder.encode(f.name));
  const dataSize = files.reduce((n, f, i) => n + 30 + names[i].length + f.data.length, 0);
  const directorySize = names.reduce((n, name) => n + 46 + name.length, 0);
  const out = new Uint8Array(dataSize + directorySize + 22);
  const view = new DataView(out.buffer);
  const offsets: number[] = [];
  const crcs: number[] = [];
  let at = 0;

  files.forEach((file, i) => {
    offsets.push(at);
    crcs.push(crc32(file.data));
    view.setUint32(at, 0x04034b50, true); // local file header
    view.setUint16(at + 4, 20, true); // version needed: 2.0
    view.setUint16(at + 6, 0x0800, true); // names are UTF-8
    view.setUint16(at + 8, 0, true); // method: stored
    view.setUint16(at + 10, time, true);
    view.setUint16(at + 12, date, true);
    view.setUint32(at + 14, crcs[i], true);
    view.setUint32(at + 18, file.data.length, true);
    view.setUint32(at + 22, file.data.length, true);
    view.setUint16(at + 26, names[i].length, true);
    view.setUint16(at + 28, 0, true);
    out.set(names[i], at + 30);
    out.set(file.data, at + 30 + names[i].length);
    at += 30 + names[i].length + file.data.length;
  });

  const directoryAt = at;
  files.forEach((file, i) => {
    view.setUint32(at, 0x02014b50, true); // central directory entry
    // Made on "Unix": macOS's unzip only keeps UTF-8 names as they are for archives that say so.
    view.setUint16(at + 4, (3 << 8) | 20, true);
    view.setUint16(at + 6, 20, true); // version needed
    view.setUint16(at + 8, 0x0800, true);
    view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, time, true);
    view.setUint16(at + 14, date, true);
    view.setUint32(at + 16, crcs[i], true);
    view.setUint32(at + 20, file.data.length, true);
    view.setUint32(at + 24, file.data.length, true);
    view.setUint16(at + 28, names[i].length, true);
    // extra, comment, disk number and internal attributes stay zero
    view.setUint32(at + 38, (0o100644 << 16) >>> 0, true); // an ordinary file, rw-r--r--
    view.setUint32(at + 42, offsets[i], true);
    out.set(names[i], at + 46);
    at += 46 + names[i].length;
  });

  view.setUint32(at, 0x06054b50, true); // end of central directory
  view.setUint16(at + 8, files.length, true);
  view.setUint16(at + 10, files.length, true);
  view.setUint32(at + 12, at - directoryAt, true);
  view.setUint32(at + 16, directoryAt, true);
  return out;
}

/**
 * A file name for each line of a batch: its position, then what the content says, with characters
 * that file systems refuse replaced. "https://example.com/a?b=1" becomes "01-example.com-a-b-1.png".
 * The number keeps the names unique and in order.
 */
export function fileNames(contents: string[], ext: string): string[] {
  const digits = Math.max(2, String(contents.length).length);
  return contents.map((text, i) => {
    const words = text
      .replace(/^[a-z][a-z0-9+.-]*:(?:\/\/)?/i, "") // the scheme says nothing
      .replace(/^www\./i, "")
      .replace(/[\u0000-\u001f\u007f<>:"/\\|?*\s=&#%+,;@!$'()[\]{}^`~]+/g, "-")
      .replace(/\.{2,}/g, ".")
      .replace(/-{2,}/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "");
    const short = [...words].slice(0, 40).join("").replace(/[-.]+$/, "");
    return `${String(i + 1).padStart(digits, "0")}${short ? `-${short}` : ""}.${ext}`;
  });
}

/** The lines of a batch that will become codes: trimmed, empty ones dropped, at most `limit`. `dropped` counts the rest. */
export function batchLines(text: string, limit: number): { lines: string[]; dropped: number } {
  const all = text.split(/\r\n?|\n/).map((l) => l.trim()).filter(Boolean);
  return { lines: all.slice(0, limit), dropped: Math.max(0, all.length - limit) };
}
