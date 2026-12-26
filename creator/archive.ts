import { crc32 } from "node:zlib";
import { fromBufferPromise } from "yauzl";
import { ZipFile } from "yazl";
import { buffer } from "node:stream/consumers";

export const archiveLimit = 32 * 1024 * 1024;
export const expandedLimit = 64 * 1024 * 1024;
export const fileLimit = 512;

export function safeName(path: string) {
  const segments = path.split("/");
  if (
    path === "@sdk.js" ||
    path.startsWith("@instance/") ||
    !path ||
    path.length > 200 ||
    path.normalize("NFC") !== path ||
    segments.length > 12 ||
    segments.some(
      (part) =>
        /^(?:\.git|\.env(?:\..*)?|\.npmrc|(?:obs|spotify|twitch)\.bin|.+\.(?:pfx|p12|pem))$/i.test(
          part,
        ) ||
        !/^[\p{L}\p{N}_.@ -]+$/u.test(part) ||
        /[ .]$/.test(part) ||
        /^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(part) ||
        ["__proto__", "prototype", "constructor"].includes(part),
    )
  )
    throw Error("Unsafe widget path: " + path.slice(0, 200));
  return path;
}

// Keep entries in memory. An archive name is never used as a host filesystem path.
export async function unpack(bytes: Buffer) {
  if (bytes.length > archiveLimit) throw Error("Archive too large");
  const zip = await fromBufferPromise(bytes, {
    strictFileNames: true,
    validateEntrySizes: true,
  });
  const files = new Map<string, Buffer>();
  const seen = new Set<string>();
  let total = 0;
  try {
    if (zip.entryCount > fileLimit) throw Error("Too many files");
    for await (const entry of zip.eachEntry()) {
      const directory = entry.fileName.endsWith("/");
      const name = safeName(
        directory ? entry.fileName.slice(0, -1) : entry.fileName,
      );
      const key = name.toLowerCase();
      if (seen.has(key)) throw Error("Duplicate file: " + name);
      seen.add(key);
      const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (
        (mode && mode !== (directory ? 0x4000 : 0x8000)) ||
        entry.isEncrypted() ||
        ![0, 8].includes(entry.compressionMethod)
      )
        throw Error("Unsupported archive entry: " + name);
      if (directory) {
        if (entry.uncompressedSize) throw Error("Invalid directory");
        continue;
      }
      total += entry.uncompressedSize;
      if (total > expandedLimit || entry.uncompressedSize > archiveLimit)
        throw Error("Expanded widget too large");
      const stream = await zip.openReadStreamPromise(entry);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > entry.uncompressedSize) throw Error("Invalid file length");
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (size !== entry.uncompressedSize || crc32(data) !== entry.crc32)
        throw Error("Corrupt widget file: " + name);
      files.set(name, data);
    }
    return files;
  } finally {
    zip.close();
  }
}

export async function pack(files: Map<string, Buffer>) {
  const zip = new ZipFile();
  if (files.size > fileLimit) throw Error("Too many files");
  let size = 0;
  for (const [name, data] of files) {
    size += data.length;
    if (size > expandedLimit || data.length > archiveLimit)
      throw Error("Expanded widget too large");
    zip.addBuffer(data, safeName(name), {
      mtime: new Date("2000-01-01T00:00:00Z"),
    });
  }
  zip.end();
  const bytes = await buffer(zip.outputStream);
  if (bytes.length > archiveLimit) throw Error("Archive too large");
  return bytes;
}
