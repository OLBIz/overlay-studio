import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, basename, posix } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { atomicWrite } from "../desktop/store";
import {
  fileLimit,
  expandedLimit,
  archiveLimit,
  pack,
  unpack,
  safeName,
} from "./archive";
import {
  manifestSchema,
  settingsSchema,
  permission,
  instanceSchema,
  defaultLayout,
  emptySchema,
  mime,
  key,
  type Info,
  type Instance,
  type Project,
  type Catalog,
  type Review,
  type Permission,
} from "./contracts";
import { checkSettings, fields, configure } from "./settings";
export type Files = Map<string, Buffer>;
const decoder = new TextDecoder("utf8", { fatal: true });
export const encode = (files: Files): Project =>
  Object.fromEntries([...files].map(([n, b]) => [n, b.toString("base64")]));
export function decode(project: Project) {
  const files: Files = new Map();
  let size = 0;
  const seen = new Set<string>();
  for (const [name, text] of Object.entries(project)) {
    const bytes = Buffer.from(text, "base64");
    size += bytes.length;
    const lower = safeName(name).toLowerCase();
    if (
      seen.has(lower) ||
      files.size >= fileLimit ||
      size > expandedLimit ||
      bytes.length > archiveLimit
    )
      throw Error("Duplicate or oversized file: " + name);
    seen.add(lower);
    files.set(name, bytes);
  }
  return files;
}
export async function collect(paths: string[], archive = false) {
  const files: Files = new Map();
  let total = 0,
    visited = 0;
  async function visit(path: string, relative: string) {
    const stat = await lstat(path);
    if (stat.isSymbolicLink() || ++visited > 1024)
      throw Error("Links or too many entries");
    if (stat.isDirectory()) {
      for (const f of await readdir(path))
        await visit(join(path, f), safeName(relative ? relative + "/" + f : f));
      return;
    }
    if (
      !stat.isFile() ||
      stat.size > archiveLimit ||
      (total += stat.size) > expandedLimit ||
      files.size >= fileLimit
    )
      throw Error("File limit exceeded");
    const name = safeName(relative || basename(path));
    if (files.has(name)) throw Error("Duplicate: " + name);
    files.set(name, await readFile(path));
  }
  for (const p of paths) await visit(p, paths.length === 1 ? "" : basename(p));
  if (
    archive &&
    files.size === 1 &&
    /\.(owidget|zip)$/i.test([...files.keys()][0])
  )
    return unpack([...files.values()][0]);
  return files;
}
export function validate(files: Files): Review {
  const get = (name: string) => {
    const data = files.get(safeName(name));
    if (!data) throw Error("Missing file: " + name);
    return data;
  };
  const json = (name: string) => {
    const file = get(name);
    if (file.length > 512 * 1024) throw Error("JSON too large: " + name);
    try {
      return JSON.parse(decoder.decode(file));
    } catch {
      throw Error("Invalid JSON: " + name);
    }
  };
  for (const name of files.keys()) safeName(name);
  const manifest = manifestSchema.parse(json("manifest.json")),
    editor = manifest.editor;
  if (new Set(manifest.permissions).size !== manifest.permissions.length)
    throw Error("Duplicate permission");
  const schema = editor?.schema
    ? settingsSchema.parse(json(editor.schema))
    : emptySchema;
  checkSettings(manifest, schema);
  const warnings: string[] = [];
  const entries = [
    manifest.entry,
    editor && "entry" in editor ? editor.entry : "",
    ...fields(schema).map((f) => f.entry ?? ""),
  ].filter(Boolean);
  if (entries.slice(1).includes(manifest.entry))
    throw Error("Editor needs a separate entry");
  for (const name of entries) {
    const bytes = get(name);
    if (bytes.length > 4 * 1024 * 1024) throw Error("HTML too large");
    const source = decoder.decode(bytes);
    for (const match of source.matchAll(
      /\b(?:src|href)\s*=\s*["']([^"'?#]+)["']/gi,
    )) {
      const url = match[1];
      if (url.startsWith("data:")) continue;
      if (!files.has(posix.join(posix.dirname(name), url)))
        warnings.push(name + " → " + url.slice(0, 120));
      if (warnings.length >= 32) break;
    }
  }
  for (const f of fields(schema))
    if (
      ["audio", "image", "video"].includes(f.type) &&
      typeof f.default === "string" &&
      f.default
    ) {
      get(f.default);
      if (!mime(f.default).startsWith(f.type + "/"))
        throw Error("Incorrect media type: " + f.id);
    }
  let preview: string | undefined;
  if (manifest.preview) {
    const image = get(manifest.preview);
    if (image.length > 2 * 1024 * 1024) throw Error("Preview exceeds 2 MiB");
    preview =
      "data:" + mime(manifest.preview) + ";base64," + image.toString("base64");
  }
  return { manifest, schema, warnings, preview };
}
const record = z.strictObject({
  id: key,
  revision: z.uuid(),
  grants: z.array(permission),
});
const indexSchema = z.strictObject({
  packages: z.array(record).max(100),
  instances: z.array(instanceSchema).max(100),
});
export const digest = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");
export function writeBytes(path: string, bytes: Buffer) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, bytes, { flag: "wx", flush: true });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}
export class Library {
  private index: z.infer<typeof indexSchema> = { packages: [], instances: [] };
  private catalog = new Map<string, Info>();
  private path: string;
  warning = "";
  constructor(readonly base: string) {
    mkdirSync(base, { recursive: true });
    this.path = join(base, "library.json");
  }
  async load() {
    if (!existsSync(this.path)) return;
    this.index = indexSchema.parse(JSON.parse(readFileSync(this.path, "utf8")));
    for (const item of this.index.packages) {
      try {
        const info = validate(await this.files(item.revision));
        if (info.manifest.id !== item.id) throw Error();
        this.catalog.set(item.id, {
          ...info,
          revision: item.revision,
          grants: item.grants.filter((g) =>
            info.manifest.permissions.includes(g),
          ),
        });
      } catch {
        this.warning += "Unavailable package: " + item.id + " ";
      }
    }
  }
  get instances() {
    return this.index.instances;
  }
  get packages() {
    return [...this.catalog.values()];
  }
  get(id: string) {
    const info = this.catalog.get(id);
    if (!info) throw Error("Package unavailable");
    return info;
  }
  instance(id: string) {
    const item = this.instances.find((x) => x.id === id);
    if (!item) throw Error("Unknown instance");
    return item;
  }
  files(revision: string) {
    return readFile(
      join(this.base, z.uuid().parse(revision) + ".owidget"),
    ).then(unpack);
  }
  private commit(next: typeof this.index) {
    const parsed = indexSchema.parse(next);
    atomicWrite(this.path, parsed);
    this.index = parsed;
  }
  async install(files: Files, grants: Permission[], expected?: string) {
    const info = validate(files),
      { manifest: m, schema } = info;
    if (grants.some((p) => !m.permissions.includes(p)))
      throw Error("Undeclared permission");
    const revision = randomUUID(),
      bytes = await pack(files);
    const old = this.index.packages.find((r) => r.id === m.id);
    if (old?.revision !== expected)
      throw Error("Package changed. Confirm the update again.");
    if (
      this.packages
        .filter((p) => p.manifest.id !== m.id)
        .reduce((n, p) => n + (p.preview?.length ?? 0), 0) +
        (info.preview?.length ?? 0) >
      32 * 1024 * 1024
    )
      throw Error("Library preview capacity reached");
    const instances = this.instances.map((i) => {
      if (i.packageId !== m.id) return i;
      const migrate = (v: Instance["settings"]) => configure(m, schema, v);
      return {
        ...i,
        settings: migrate(i.settings),
        presets: Object.fromEntries(
          Object.entries(i.presets).map(([k, v]) => [k, migrate(v)]),
        ),
      };
    });
    const target = join(this.base, revision + ".owidget");
    writeBytes(target, bytes);
    try {
      this.commit({
        packages: [
          ...this.index.packages.filter((r) => r.id !== m.id),
          { id: m.id, revision, grants },
        ],
        instances,
      });
    } catch (error) {
      rmSync(target, { force: true });
      throw error;
    }
    this.catalog.set(m.id, { ...info, revision, grants });
    if (old) this.cleanup(old.revision);
  }
  private cleanup(revision: string) {
    try {
      rmSync(join(this.base, revision + ".owidget"), { force: true });
    } catch {
      this.warning = "Unused archive retained";
    }
  }
  remove(id: string) {
    if (this.instances.some((i) => i.packageId === id))
      throw Error("Delete the package's overlays first");
    const old = this.get(id);
    this.commit({
      ...this.index,
      packages: this.index.packages.filter((r) => r.id !== id),
    });
    this.catalog.delete(id);
    this.cleanup(old.revision);
  }
  grant(id: string, grants: Permission[]) {
    const info = this.get(id);
    if (grants.some((g) => !info.manifest.permissions.includes(g)))
      throw Error("Undeclared permission");
    this.commit({
      ...this.index,
      packages: this.index.packages.map((r) =>
        r.id === id ? { ...r, grants } : r,
      ),
    });
    this.catalog.set(id, { ...info, grants });
  }
  create(id: string, copy?: Instance) {
    const { manifest, schema } = this.get(id);
    const item: Instance = {
      ...(copy ?? {
        name: manifest.name,
        packageId: id,
        enabled: true,
        settings: configure(manifest, schema, {}),
        layout: defaultLayout(manifest),
        assets: {},
        presets: {},
      }),
      id: randomUUID(),
    };
    if (copy) item.name = copy.name.slice(0, 110) + " · copy";
    this.commit({ ...this.index, instances: [item, ...this.instances] });
    return item;
  }
  save(item: Instance, remove = false) {
    const current = this.instance(item.id),
      { manifest, schema } = this.get(current.packageId);
    if (item.packageId !== current.packageId) throw Error("Invalid package");
    const settings = configure(manifest, schema, item.settings, true);
    this.commit({
      ...this.index,
      instances: remove
        ? this.instances.filter((i) => i.id !== item.id)
        : this.instances.map((i) =>
            i.id === item.id ? { ...item, settings } : i,
          ),
    });
  }
  catalogData(drafts: Catalog["drafts"]): Catalog {
    return {
      packages: this.packages,
      instances: this.instances,
      drafts,
      warning: this.warning,
    };
  }
}
