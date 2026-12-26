import { dialog, clipboard, shell } from "electron";
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, extname, basename } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  defaultLayout,
  mime,
  instanceSchema,
  type Instance,
  type Notice,
  type Info,
  type Frame,
} from "./contracts";
import { configure, fields } from "./settings";
import {
  Library,
  collect,
  encode,
  decode,
  validate,
  digest,
  writeBytes,
  type Files,
} from "./packages";
import { archiveLimit, pack, unpack } from "./archive";
import { DataHub, type Providers } from "./hub";
import { Host } from "./host";
import { Runtime } from "./runtime";
import { sourceURL, type Command, type Reply } from "./api";
type Draft = { info: Info; item: Instance; files: Files; assets: Files };
export class Creator {
  readonly host: Host;
  readonly library: Library;
  readonly runtime: Runtime;
  private drafts = new Map<string, string>();
  private draft?: Draft;
  private frames = new Map<string, Promise<Frame>>();
  private assets = new Map<string, Files>();
  private projects = new Map<string, WeakRef<Files>>();
  private loading = new Map<string, Promise<Files>>();
  private failed = false;
  private base: string;
  constructor(
    base: string,
    private bundle: string,
    private port: () => number,
    providers: Providers,
    private notify: (n: Notice) => void,
  ) {
    this.base = join(base, "creator");
    this.library = new Library(this.base);
    this.host = new Host(
      readFileSync(join(bundle, "sdk.js"), "utf8"),
      readFileSync(join(bundle, "source.js"), "utf8"),
      (id) => this.source(id),
      (id) => {
        const frame = this.frames.get(id);
        this.frames.delete(id);
        void frame?.then(
          (view) => this.runtime.release(view.id),
          () => {},
        );
        this.assets.delete(id);
      },
    );
    this.runtime = new Runtime(
      this.host,
      new DataHub(providers),
      this.base,
      notify,
    );
  }
  async load() {
    try {
      await this.library.load();
    } catch {
      this.failed = true;
      this.library.warning =
        "Creator library unreadable. Original files preserved.";
    }
    for (const name of readdirSync(this.base)) {
      const id = name.match(/^draft-([a-f0-9-]{36})\.owidget$/)?.[1];
      if (!id) continue;
      try {
        const archive = await unpack(readFileSync(this.path(id)));
        this.drafts.set(id, this.title(archive));
      } catch {
        this.drafts.set(id, "Invalid draft");
      }
    }
  }
  private title(files: Files) {
    try {
      const name = JSON.parse(files.get("manifest.json")!.toString()).name;
      if (typeof name === "string") return name.slice(0, 120);
    } catch {
      /* An invalid draft remains editable. */
    }
    return "Untitled";
  }
  private path(id: string) {
    return join(this.base, "draft-" + z.uuid().parse(id) + ".owidget");
  }
  private list() {
    return this.library.catalogData(
      [...this.drafts].map(([id, name]) => ({ id, name })),
    );
  }
  private files(revision: string) {
    const cached = this.projects.get(revision)?.deref();
    if (cached) return Promise.resolve(cached);
    if (!this.loading.has(revision)) {
      const request = this.library
        .files(revision)
        .then((files) => {
          this.projects.set(revision, new WeakRef(files));
          return files;
        })
        .finally(() => this.loading.delete(revision));
      this.loading.set(revision, request);
    }
    return this.loading.get(revision)!;
  }
  private context(scope: string) {
    if (scope.startsWith("draft:")) {
      if (!this.draft || "draft:" + this.draft.item.id !== scope)
        throw Error("Draft not ready");
      return this.draft;
    }
    const item = this.library.instance(scope);
    const info = this.library.get(item.packageId);
    if (!this.assets.has(scope)) {
      const files: Files = new Map();
      for (const name of Object.values(item.assets)) {
        const path = join(this.base, name);
        if (existsSync(path)) files.set(name, readFileSync(path));
      }
      this.assets.set(scope, files);
    }
    return { info, item, assets: this.assets.get(scope)! };
  }
  private update(scope: string, next: Instance) {
    const { info } = this.context(scope);
    const item = instanceSchema.parse({
      ...next,
      settings: configure(info.manifest, info.schema, next.settings, true),
    });
    if (scope.startsWith("draft:")) this.draft!.item = item;
    else this.library.save(item);
    this.runtime.settings(scope);
    this.notify({ item, scope });
  }
  private change(scope: string, cmd: Extract<Command, { op: "patch" }>) {
    const { item, info } = this.context(scope);
    const settings = cmd.reset
      ? configure(info.manifest, info.schema, {})
      : { ...item.settings, ...cmd.patch };
    this.update(scope, {
      ...item,
      settings,
      layout: cmd.layout ?? item.layout,
      name: cmd.name ?? item.name,
      timer: cmd.timer === undefined ? item.timer : (cmd.timer ?? undefined),
    });
    if (cmd.layout) this.host.publish();
  }
  private invalidate(id: string) {
    this.frames.delete(id);
    this.runtime.close(id);
    this.assets.delete(id);
  }
  private invalidatePackage(packageId: string) {
    for (const i of this.library.instances)
      if (i.packageId === packageId) this.invalidate(i.id);
    this.projects.clear();
    this.host.publish();
  }
  portChanged() {
    this.host.disconnect();
    for (const i of this.library.instances) this.invalidate(i.id);
    if (this.draft) this.runtime.close("draft:" + this.draft.item.id);
  }
  private async source(id: string) {
    const item = this.library.instances.find((i) => i.id === id);
    if (!item?.enabled) return;
    if (!this.frames.has(id)) {
      const loading = this.launch(
        { op: "launch", scope: id, live: true, editor: false },
        true,
      );
      this.frames.set(id, loading);
      loading.catch(() => {
        if (this.frames.get(id) === loading) this.frames.delete(id);
      });
    }
    return { ...(await this.frames.get(id)!), layout: item.layout };
  }
  private async launch(cmd: Extract<Command, { op: "launch" }>, obs = false) {
    const { scope, editor, live } = cmd;
    const draft = scope.startsWith("draft:");
    const { info } = this.context(scope);
    const grants = draft
      ? info.manifest.permissions.filter(
          (p) => !live || cmd.grants?.includes(p),
        )
      : info.grants;
    const ed = info.manifest.editor;
    const entry = editor
      ? (cmd.entry ?? (ed && "entry" in ed ? ed.entry : undefined))
      : info.manifest.entry;
    if (
      !entry ||
      (editor &&
        !(
          ed &&
          "entry" in ed &&
          (entry === ed.entry ||
            fields(info.schema).some(
              (f) => f.type === "custom" && f.entry === entry,
            ))
        ))
    )
      throw Error("Editor unavailable");
    const files = draft ? this.draft!.files : await this.files(info.revision);
    if (
      this.context(scope).info !== info ||
      (obs && !this.context(scope).item.enabled)
    )
      throw Error("Session expired");
    const current = () => this.context(scope).item;
    return this.runtime.launch(this.port(), {
      scope,
      mode: editor ? "editor" : obs ? "obs" : "preview",
      files,
      info: { ...info, grants },
      entry,
      assets: () => this.context(scope).assets,
      current,
      demo: !live,
      update: (patch) =>
        this.change(scope, {
          op: "patch",
          scope,
          patch: patch ?? undefined,
          reset: patch === null,
        }),
    });
  }
  private async saveDraft(
    id: string,
    files: Files,
    write = true,
  ): Promise<Reply> {
    if (write) writeBytes(this.path(id), await pack(files));
    if (this.draft) this.runtime.close("draft:" + this.draft.item.id);
    const old = this.draft?.item.id === id ? this.draft : undefined;
    this.draft = undefined;
    this.drafts.set(id, this.title(files));
    try {
      const review = validate(files),
        { manifest, schema } = review;
      const item: Instance = {
        id,
        packageId: manifest.id,
        enabled: true,
        name: manifest.name,
        settings: configure(manifest, schema, old?.item.settings ?? {}),
        presets: {},
        layout: defaultLayout(manifest),
        assets: old?.item.assets ?? {},
      };
      this.draft = {
        info: { ...review, revision: randomUUID(), grants: [] },
        item,
        files,
        assets: old?.assets ?? new Map(),
      };
      return { id, review, item };
    } catch (e) {
      return { id, issue: String(e).slice(0, 900) };
    }
  }
  private async saveAs(name: string, bytes: Buffer) {
    const out = await dialog.showSaveDialog({
      defaultPath: name,
      filters: [
        { name: "Overlay Studio", extensions: [extname(name).slice(1)] },
      ],
    });
    if (!out.filePath) return {};
    if (extname(out.filePath).toLowerCase() !== extname(name))
      throw Error("Unexpected file extension");
    writeBytes(out.filePath, bytes);
    return { success: true };
  }
  private async chooseMedia(scope: string, id: string, clear = false) {
    const { info } = this.context(scope);
    const field = fields(info.schema).find((f) => f.id === id);
    if (!field || !["image", "audio", "video"].includes(field.type))
      throw Error("Unknown asset field");
    const paths = clear
      ? []
      : (await dialog.showOpenDialog({ properties: ["openFile"] })).filePaths;
    if (!clear && !paths.length) return;
    const files = await collect(paths);
    const { item, assets } = this.context(scope);
    const next = structuredClone(item);
    delete next.assets[id];
    next.settings[id] = field.default ?? "";
    if (!clear) {
      const name = basename(paths[0]),
        bytes = files.get(name)!;
      if (!mime(name).startsWith(field.type + "/"))
        throw Error("Expected " + field.type);
      const hash = digest(bytes) + extname(name).toLowerCase();
      next.assets[id] = hash;
      if (
        Object.values(next.assets).reduce(
          (size, n) =>
            size + (n === hash ? bytes.length : (assets.get(n)?.length ?? 0)),
          0,
        ) > archiveLimit
      )
        throw Error("Instance assets exceed 32 MiB");
      if (!scope.startsWith("draft:")) writeBytes(join(this.base, hash), bytes);
      assets.set(hash, bytes);
      next.settings[id] = "@instance/" + id;
    }
    this.update(scope, next);
    for (const name of assets.keys())
      if (!Object.values(next.assets).includes(name)) assets.delete(name);
    this.collectAssets();
  }
  private collectAssets() {
    const used = new Set(
      this.library.instances.flatMap((i) => Object.values(i.assets)),
    );
    for (const name of readdirSync(this.base))
      if (/^[a-f0-9]{64}\.[a-z0-9]+$/.test(name) && !used.has(name))
        rmSync(join(this.base, name), { force: true });
  }
  private async config(
    item: Instance,
    save: boolean,
    include = false,
  ): Promise<Reply> {
    const { info, assets } = this.context(item.id);
    if (save) {
      const files: Files = include ? new Map(assets) : new Map();
      const data = structuredClone(item);
      if (!include) {
        data.assets = {};
        for (const k of Object.keys(data.settings))
          if (String(data.settings[k]).startsWith("@instance/"))
            delete data.settings[k];
        for (const p of Object.values(data.presets))
          for (const k of Object.keys(p))
            if (String(p[k]).startsWith("@instance/")) delete p[k];
      }
      files.set(
        "config.json",
        Buffer.from(JSON.stringify({ ...data, timer: undefined })),
      );
      return this.saveAs(item.packageId + ".oconfig", await pack(files));
    }
    const { filePaths } = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "Overlay config", extensions: ["oconfig"] }],
    });
    if (!filePaths.length) return {};
    if (statSync(filePaths[0]).size > archiveLimit)
      throw Error("Config too large");
    const files = await unpack(readFileSync(filePaths[0]));
    const data = instanceSchema.parse(
      JSON.parse(files.get("config.json")!.toString()),
    );
    if (item.packageId !== data.packageId) throw Error("Wrong package");
    const allowed = fields(info.schema);
    let total = 0;
    const imported: Files = new Map();
    for (const [id, name] of Object.entries(data.assets)) {
      const bytes = files.get(name),
        type = allowed.find((f) => f.id === id)?.type;
      if (
        !bytes ||
        !type ||
        !["image", "video", "audio"].includes(type) ||
        !mime(name).startsWith(type + "/") ||
        digest(bytes) + extname(name) !== name
      )
        throw Error("Invalid asset");
      total += bytes.length;
      if (total > archiveLimit) throw Error("Instance assets exceed 32 MiB");
      imported.set(name, bytes);
    }
    for (const v of Object.values(data.presets))
      configure(info.manifest, info.schema, v, true);
    configure(info.manifest, info.schema, data.settings, true);
    try {
      for (const [name, bytes] of imported)
        writeBytes(join(this.base, name), bytes);
      this.library.save({
        ...item,
        settings: data.settings,
        assets: data.assets,
        layout: data.layout,
        presets: data.presets,
      });
    } finally {
      this.collectAssets();
    }
    this.assets.set(item.id, imported);
    this.runtime.settings(item.id);
    this.host.publish();
    return { catalog: this.list() };
  }
  async run(cmd: Command): Promise<Reply> {
    const lib = this.library;
    if (this.failed && cmd.op !== "list") throw Error(lib.warning);
    switch (cmd.op) {
      case "relative": {
        const files = await unpack(readFileSync(this.path(cmd.id)));
        if (!files.has(cmd.path)) throw Error("Missing file");
        clipboard.writeText(cmd.path);
        return { success: true };
      }
      case "list":
        return { catalog: this.list(), item: this.draft?.item };
      case "docs": {
        const bytes = readFileSync(join(this.bundle, cmd.file));
        if (cmd.snippet === undefined) return this.saveAs(cmd.file, bytes);
        const text = bytes.toString("utf8").replaceAll("\r", "");
        if (!text.includes(cmd.snippet))
          throw Error("Unknown documentation excerpt");
        clipboard.writeText(cmd.snippet);
        return { success: true };
      }
      case "open": {
        const id = cmd.id ?? randomUUID();
        let files: Files;
        if (cmd.id) files = await unpack(readFileSync(this.path(cmd.id)));
        else if (cmd.packageId)
          files = await this.files(lib.get(cmd.packageId).revision);
        else
          files = await unpack(
            readFileSync(
              join(this.bundle, "example-" + (cmd.example ?? 0) + ".owidget"),
            ),
          );
        if (!cmd.id && !cmd.packageId && !cmd.example) {
          const m = JSON.parse(files.get("manifest.json")!.toString());
          m.id = "creator.widget-" + id.slice(0, 8);
          files.set("manifest.json", Buffer.from(JSON.stringify(m, null, 2)));
        }
        return {
          ...(await this.saveDraft(id, files, !cmd.id)),
          files: encode(files),
        };
      }
      case "import": {
        const folder = cmd.kind === "folder" || cmd.kind === "assets";
        const paths =
          cmd.kind === "drop"
            ? cmd.paths
            : (
                await dialog.showOpenDialog({
                  properties: folder
                    ? ["openDirectory"]
                    : cmd.kind === "files"
                      ? ["openFile", "multiSelections"]
                      : ["openFile"],
                  filters:
                    cmd.kind === "package"
                      ? [
                          {
                            name: "Overlay Widget",
                            extensions: ["owidget", "zip"],
                          },
                        ]
                      : [],
                })
              ).filePaths;
        if (!paths?.length) return {};
        const files = await collect(
          paths,
          cmd.kind === "package" || cmd.kind === "drop",
        );
        if (!files.size) throw Error("Empty project");
        return { files: encode(files) };
      }
      case "draft":
        return this.saveDraft(cmd.id, decode(cmd.files));
      case "forget":
        this.drafts.delete(cmd.id);
        rmSync(this.path(cmd.id), { force: true });
        this.runtime.close("draft:" + cmd.id);
        if (this.draft?.item.id === cmd.id) this.draft = undefined;
        break;
      case "install": {
        const files = await unpack(readFileSync(this.path(cmd.id)));
        const { manifest } = validate(files);
        await lib.install(files, cmd.grants, cmd.expected);
        this.invalidatePackage(manifest.id);
        break;
      }
      case "export": {
        const bytes = readFileSync(this.path(cmd.id));
        if (!cmd.source) validate(await unpack(bytes));
        const fileName =
          this.drafts
            .get(cmd.id)
            ?.replace(/[^\p{L}\p{N} _-]/gu, "")
            .trim() || "widget";
        return this.saveAs(
          fileName + (cmd.source ? ".zip" : ".owidget"),
          bytes,
        );
      }
      case "manage":
        if (cmd.grants) lib.grant(cmd.packageId, cmd.grants);
        else lib.remove(cmd.packageId);
        this.invalidatePackage(cmd.packageId);
        break;
      case "create":
        return { id: lib.create(cmd.packageId).id, catalog: this.list() };
      case "item": {
        const i = lib.instance(cmd.id);
        if (cmd.action === "copy" || cmd.action === "open") {
          const url = sourceURL(this.port(), i.id);
          if (cmd.action === "copy") clipboard.writeText(url);
          else await shell.openExternal(url);
          return { success: true };
        }
        if (cmd.action === "export" || cmd.action === "import")
          return this.config(i, cmd.action === "export", cmd.withAssets);
        if (cmd.action === "duplicate")
          return { id: lib.create(i.packageId, i).id, catalog: this.list() };
        if (cmd.action === "reset") {
          this.library.save({
            ...i,
            settings: configure(
              lib.get(i.packageId).manifest,
              lib.get(i.packageId).schema,
              {},
            ),
            layout: defaultLayout(lib.get(i.packageId).manifest),
            assets: {},
          });
          this.assets.delete(i.id);
          this.runtime.settings(i.id);
          this.collectAssets();
        } else {
          this.invalidate(i.id);
          lib.save({ ...i, enabled: !i.enabled }, cmd.action === "delete");
          if (cmd.action === "delete") {
            rmSync(join(this.base, "storage-" + i.id + ".json"), {
              force: true,
            });
            this.collectAssets();
          }
        }
        this.host.publish();
        break;
      }
      case "preset": {
        const item = structuredClone(lib.instance(cmd.id));
        if (cmd.action === "save") item.presets[cmd.name] = item.settings;
        if (cmd.action === "delete") delete item.presets[cmd.name];
        if (cmd.action === "load") item.settings = item.presets[cmd.name];
        this.update(cmd.id, item);
        break;
      }
      case "patch":
        this.change(cmd.scope, cmd);
        return { item: this.context(cmd.scope).item };
      case "asset":
        await this.chooseMedia(cmd.scope, cmd.field, cmd.clear);
        return { item: this.context(cmd.scope).item };
      case "action":
        this.runtime.action(cmd.scope, cmd.field);
        return {};
      case "launch":
        return { frame: await this.launch(cmd) };
      case "release":
        this.runtime.release(cmd.id);
        return {};
      case "simulate":
        this.runtime.test(cmd.scope, cmd.scenario, cmd.text);
        return {};
    }
    return { catalog: this.list() };
  }
}
