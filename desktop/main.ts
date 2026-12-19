import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  ipcMain,
  safeStorage,
  shell,
  session,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import {
  WindowsMusicProvider,
  players,
  allowedPlayer,
  forBroadcast,
} from "../providers/windows";
import {
  automatic,
  boundService,
  canBind,
  resolvePlayer,
  serviceSource,
  services,
} from "../shared/services";
import { RhythmMeter } from "../providers/rhythm";
import { Store } from "./store";
import { MockMusicProvider } from "../providers/mock";
import { SpotifyProvider } from "../providers/spotify";
import { OverlayServer } from "../server/http";
import {
  action,
  urlFor,
  makeItem,
  type Action,
  type Studio,
  type Data,
} from "../shared/model";
const ui = join(__dirname, "../ui"),
  entry = join(ui, "index.html"),
  icon = join(ui, "icon.ico");
let win: BrowserWindow | undefined,
  tray: Tray | undefined,
  quitting = false;
function show() {
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app
    .whenReady()
    .then(start)
    .catch((err) => {
      console.error(err);
      app.quit();
    });
}
async function start() {
  const base = app.getPath("userData"),
    store = new Store(join(base, "studio.json")),
    secret = join(base, "spotify.bin");
  let data = store.load(),
    online = false,
    error = "";
  const demo = new MockMusicProvider();
  const windows = new WindowsMusicProvider(() =>
    resolvePlayer(data.player, data.bindings),
  );
  const live = () => (data.player ? windows.current : demo.current);
  let available: string[] = [];
  const spotify = new SpotifyProvider(
    () => data.clientId,
    {
      available: () =>
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== "linux" ||
          safeStorage.getSelectedStorageBackend() !== "basic_text"),
      read: () =>
        existsSync(secret)
          ? safeStorage.decryptString(readFileSync(secret))
          : "",
      write: (v) =>
        writeFileSync(secret, safeStorage.encryptString(v), { mode: 0o600 }),
      remove: () => rmSync(secret, { force: true }),
    },
    (url) => shell.openExternal(url),
  );
  const meter = new RhythmMeter(
    app.isPackaged
      ? join(process.resourcesPath, "OverlayMeter.exe")
      : join(__dirname, "../native/OverlayMeter.exe"),
    (levels) => {
      if (!data.player) {
        // A linked Spotify account can play on another device. Only use a local player meter.
        if (
          spotify.current.isPlaying &&
          meter.mode === "player" &&
          win &&
          !win.isDestroyed() &&
          win.isVisible()
        )
          win.webContents.send("rhythm", levels, true);
        return;
      }
      if (!windows.current.isPlaying) return;
      if (win && !win.isDestroyed() && win.isVisible())
        win.webContents.send(
          "rhythm",
          levels,
          windows.current.providerId === "windows-private",
        );
      if (windows.current.providerId === "windows")
        server.publishLevels(levels);
    },
    notify,
  );
  function syncMeter() {
    const source = data.player
      ? windows.current.isPlaying
        ? windows.activeApp
        : ""
      : spotify.current.isPlaying
        ? "Spotify.exe"
        : "";
    meter.follow(
      data.items.some((item) => item.enabled && item.config.equalizer)
        ? source
        : "",
    );
  }
  function state(): Studio {
    return {
      ...data,
      status: { online, error, clients: server.count },
      demo: demo.current,
      live: live(),
      players: available,
      activeApp: windows.activeApp,
      meter: meter.mode,
      spotify: spotify.current,
      message: spotify.message,
      maximized: !!win?.isMaximized(),
      warning: store.warning,
    };
  }
  function notify() {
    if (win && !win.isDestroyed()) win.webContents.send("state", state());
  }
  function createServer() {
    return new OverlayServer(
      () => data,
      () => forBroadcast(live()),
      ui,
      notify,
      (q) => spotify.callback(q),
    );
  }
  let server = createServer();
  function portError(err: unknown, port: number) {
    return (err as NodeJS.ErrnoException).code === "EADDRINUSE"
      ? "Port " + port + " is in use. Choose another port in Settings."
      : "Cannot open port " + port + ". Check Settings.";
  }
  try {
    await server.listen(data.port);
    online = true;
  } catch (err) {
    error = portError(err, data.port);
  }
  demo.start(() => {
    server.publish();
    notify();
  });
  const changed = () => {
    syncMeter();
    server.publish();
    notify();
  };
  if (data.player) windows.start(changed);
  spotify.start(() => {
    syncMeter();
    notify();
  });
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1220,
    height: 824,
    minWidth: 970,
    minHeight: 660,
    backgroundColor: "#101013",
    frame: false,
    show: false,
    icon,
    title: "Overlay Studio",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  });
  win.webContents.on("will-redirect", (e) => e.preventDefault());
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.on("maximize", notify).on("unmaximize", notify);
  win.on("close", (e) => {
    if (!quitting && tray) {
      e.preventDefault();
      win?.hide();
    }
  });
  win.on("closed", () => app.quit());
  app.on("before-quit", () => {
    quitting = true;
    demo.stop();
    meter.stop();
    windows.stop();
    spotify.stop();
    tray?.destroy();
    void server.close();
  });
  function syncTray() {
    if (data.tray && !tray) {
      tray = new Tray(icon);
      tray.setToolTip("Overlay Studio");
      tray.on("click", show);
    } else if (!data.tray) {
      tray?.destroy();
      tray = undefined;
    }
    if (tray) {
      tray.setContextMenu(
        Menu.buildFromTemplate([
          {
            label:
              data.language === "ru"
                ? "Открыть Overlay Studio"
                : "Open Overlay Studio",
            click: show,
          },
          { type: "separator" },
          {
            label: data.language === "ru" ? "Выйти" : "Quit",
            click: () => app.quit(),
          },
        ]),
      );
    }
  }
  syncTray();
  function save(next: Data) {
    store.save(next);
    data = next;
  }
  async function handle(cmd: Action) {
    if (cmd.type === "window") {
      if (cmd.op === "close") win?.close();
      if (cmd.op === "minimize") win?.minimize();
      if (cmd.op === "maximize") {
        if (win?.isMaximized()) win.unmaximize();
        else win?.maximize();
      }
    } else if (cmd.type === "settings") {
      const { port, tray, startup } = cmd;
      if (spotify.current.connection === "loading" && port !== data.port)
        throw Error("Finish Spotify sign-in before changing ports.");
      const replacement = port !== data.port || !online ? createServer() : null;
      if (replacement)
        try {
          await replacement.listen(port);
        } catch (err) {
          await replacement.close();
          throw Error(portError(err, port));
        }
      try {
        if (startup !== data.startup)
          app.setLoginItemSettings({
            openAtLogin: startup,
            path: process.execPath,
            args: app.isPackaged ? [] : [app.getAppPath()],
          });
        save({ ...data, port, tray, startup });
      } catch (err) {
        await replacement?.close();
        throw err;
      }
      syncTray();
      if (replacement) {
        const old = server;
        server = replacement;
        online = true;
        error = "";
        await old.close();
      }
    } else if (cmd.type === "language") {
      save({ ...data, language: cmd.language });
      syncTray();
    } else if (cmd.type === "theme") {
      save({ ...data, theme: cmd.theme });
    } else if (cmd.type === "scan") {
      try {
        available = await players();
      } catch {
        available = [];
        throw Error("Windows could not read media sessions.");
      }
    } else if (cmd.type === "openService") {
      await shell.openExternal(services[cmd.service].url);
    } else if (cmd.type === "bind") {
      const bindings = { ...data.bindings };
      const source = serviceSource(cmd.service);
      if (cmd.source) {
        if (
          !available.includes(cmd.source) ||
          !allowedPlayer(cmd.source) ||
          !canBind(cmd.service, cmd.source)
        )
          throw Error("Refresh the player list.");
        bindings[cmd.service] = cmd.source;
      } else delete bindings[cmd.service];
      const player = cmd.source
        ? source
        : data.player === source
          ? ""
          : data.player;
      save({ ...data, bindings, player });
      if (cmd.source || !player) {
        if (player) windows.start(changed);
        else windows.stop();
        server.publish();
      }
    } else if (cmd.type === "player") {
      if (
        cmd.source &&
        cmd.source !== automatic &&
        !(
          boundService(cmd.source) && resolvePlayer(cmd.source, data.bindings)
        ) &&
        !available.includes(cmd.source) &&
        cmd.source !== data.player
      )
        throw Error("Refresh the player list.");
      save({ ...data, player: cmd.source });
      if (cmd.source) windows.start(changed);
      else windows.stop();
      server.publish();
    } else if (cmd.type === "connect") {
      if (!online) throw Error("Start the local server first.");
      save({ ...data, clientId: cmd.clientId });
      await spotify.authorize(data.port);
    } else if (cmd.type === "spotify") {
      if (cmd.op === "disconnect") {
        spotify.disconnect();
        save({ ...data, clientId: "" });
      }
      if (cmd.op === "retry") spotify.retry();
      if (cmd.op === "open" && spotify.current.trackId)
        await shell.openExternal(
          "https://open.spotify.com/track/" + spotify.current.trackId,
        );
    } else if (cmd.type !== "read") {
      const items = data.items.slice();
      if (cmd.type === "create") items.unshift(makeItem(cmd.name, cmd.kind));
      else {
        const idx = items.findIndex((i) => i.id === cmd.id),
          item = items[idx];
        if (!item) throw Error("Overlay no longer exists.");
        switch (cmd.type) {
          case "copy":
            if (!online) throw Error("Server offline. Check Settings.");
            clipboard.writeText(urlFor(data.port, item.id, item.kind));
            return state();
          case "config":
            items[idx] = { ...item, config: cmd.config };
            break;
          case "rename":
            items[idx] = { ...item, name: cmd.name };
            break;
          case "toggle":
            items[idx] = { ...item, enabled: !item.enabled };
            break;
          case "delete":
            items.splice(idx, 1);
            break;
          case "duplicate":
            items.unshift({
              ...item,
              name:
                item.name.slice(0, 47) +
                (data.language === "ru" ? " копия" : " copy"),
              id: crypto.randomUUID(),
            });
            break;
        }
      }
      if (items.length > 100) throw Error("Maximum of 100 overlays reached.");
      save({ ...data, items });
      server.publish();
    }
    syncMeter();
    return state();
  }
  let queue = Promise.resolve();
  ipcMain.handle("studio", (e, input: unknown) => {
    if (
      e.sender !== win?.webContents ||
      e.senderFrame !== win.webContents.mainFrame ||
      e.senderFrame.url !== pathToFileURL(entry).href
    )
      throw Error("Invalid sender");
    const cmd = action.parse(input);
    const result = queue.then(() => handle(cmd));
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  });
  win.once("ready-to-show", show);
  await win.loadFile(entry);
}
