import {
  mkdirSync,
  openSync,
  readSync,
  closeSync,
  renameSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

// Stage Electron Builder's unpacked files and update metadata outside release.
// Rename on the same volume so failed builds leave the current installer intact.
const name = "Overlay-Studio-Setup.exe";
const source = join("dist", "package", name);
const target = join("release", name);
const header = Buffer.alloc(2);
const fd = openSync(source, "r");
try {
  readSync(fd, header, 0, 2, 0);
  if (header.toString("ascii") !== "MZ" || statSync(source).size < 1024 * 1024)
    throw Error("Invalid installer. The previous version was not replaced.");
} finally {
  closeSync(fd);
}
mkdirSync("release", { recursive: true });
renameSync(source, target);
console.log("Windows installer saved to " + target);
