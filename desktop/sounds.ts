import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { dialog } from "electron";
export async function importSound(directory: string) {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [{ name: "Audio", extensions: ["mp3", "wav", "ogg"] }],
  });
  if (canceled || !filePaths.length) return;
  const path = filePaths[0],
    ext = extname(path).toLowerCase();
  const info = await stat(path);
  if (!info.isFile() || info.size > 5 * 1024 * 1024 || info.size < 12)
    throw Error("Invalid audio file");
  const bytes = await readFile(path);
  const magic = bytes.toString("ascii", 0, 4);
  const valid =
    (ext === ".wav" &&
      magic === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WAVE") ||
    (ext === ".ogg" && magic === "OggS") ||
    (ext === ".mp3" &&
      (magic.startsWith("ID3") ||
        (bytes[0] === 255 && (bytes[1] & 224) === 224)));
  if (!valid) throw Error("Invalid audio file");
  const name = createHash("sha256").update(bytes).digest("hex") + ext;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, name), bytes, { mode: 0o600 });
  return name;
}
