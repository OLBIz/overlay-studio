import { Creator } from "../creator/service";
import { commands } from "../creator/api";
import { z } from "zod";
import { Timers } from "./timers";
import { labels, commandSchema, obsRequest } from "../shared/countdown";
import { powerMonitor } from "electron";
import { readFile } from "node:fs/promises";
import { importSound } from "./sounds";
import {
  soundFile,
  eventTypes,
  twitchDeveloperConsole,
} from "../shared/activity";
import { MockStreamEventProvider } from "../providers/mockActivity";
import { TwitchProvider } from "../providers/twitch";
import { TwitchChatProvider } from "../providers/twitchChat";
import { ChatSessions } from "./chat";
import type { Vault } from "../providers/spotify";
import {
  app,
  BrowserWindow,
  nativeTheme,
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
import {
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import {
  WindowsMusicProvider,
  players,
  allowedPlayer,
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
  itemSchema,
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
    sounds = join(base, "sounds");
  const firstVisit = !existsSync(join(base, "studio.json"));
  const follow = join(base, "follow-system");
  let systemTheme = existsSync(follow);
  const theme = () =>
    systemTheme
      ? nativeTheme.shouldUseDarkColors
        ? "dark"
        : "light"
      : data.theme;
  let data = store.load(),
    online = false,
    error = "";
  const demo = new MockMusicProvider();
  const windows = new WindowsMusicProvider(() =>
    resolvePlayer(data.player, data.bindings),
  );
  const live = () => (data.player ? windows.current : demo.current);
  let available: string[] = [];
  function vault(name: string): Vault {
    const secret = join(base, name);
    return {
      available: () =>
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== "linux" ||
          safeStorage.getSelectedStorageBackend() !== "basic_text"),
      read: () =>
        existsSync(secret)
          ? safeStorage.decryptString(readFileSync(secret))
          : "",
      write: (v) => {
        writeFileSync(secret + ".tmp", safeStorage.encryptString(v), {
          mode: 0o600,
          flush: true,
        });
        renameSync(secret + ".tmp", secret);
      },
      remove: () => rmSync(secret, { force: true }),
    };
  }
  const simulations = new Map<string, MockStreamEventProvider>();
  const twitch = new TwitchProvider(
    () => data.twitchClientId,
    vault("twitch.bin"),
    (url) => shell.openExternal(url),
  );
  const spotify = new SpotifyProvider(
    () => data.clientId,
    vault("spotify.bin"),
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
      data.items.some(
        (item) =>
          item.kind === "music" && item.enabled && item.config.equalizer,
      )
        ? source
        : "",
    );
  }
  function state(): Studio {
    return {
      ...data,
      firstVisit,
      systemTheme,
      theme: theme(),
      obsStatus: (({ connected, error, current, version }) => ({
        connected,
        error,
        current,
        version,
      }))(timers.obs.status),
      twitch: twitch.status,
      sources: server.sources,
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
  let previewChat: string | undefined;
  const chats = new ChatSessions(
    new TwitchChatProvider(twitch),
    (id, frame) => {
      if (previewChat === id && win && !win.isDestroyed())
        win.webContents.send("chat", id, frame);
      server.publish(false, id);
    },
  );
  chats.sync(data.items);
  const timers = new Timers(
    base,
    (id) => server.publish(false, id),
    (cue) => {
      if (win && !win.isDestroyed()) win.webContents.send("cue", cue);
    },
  );
  timers.obs.onStatus = notify;
  const obsVault = vault("obs.bin");
  const creator = new Creator(
    base,
    __dirname,
    () => {
      if (!online) throw Error("Server offline. Check Settings.");
      return data.port;
    },
    {
      music: live,
      obs: () => timers.obs.status,
      twitch: () => twitch.status,
      stream: () => twitch.streamInfo(),
      timer: (id) => {
        const item = data.items.find(
          (i) => i.kind === "countdown" && i.enabled && (!id || i.id === id),
        );
        return item ? timers.frame(item.id) : undefined;
      },
    },
    (notice) => {
      if (win && !win.isDestroyed())
        win.webContents.send("creator-notice", notice);
    },
  );
  await creator.load();
  const offCreator = twitch.chat.subscribe((event) =>
    creator.runtime.event("chat", event),
  );
  function createServer() {
    return new OverlayServer(
      () => data,
      live,
      ui,
      notify,
      (q) => spotify.callback(q),
      sounds,
      chats.snapshot,
      timers.frame,
      creator.host,
    );
  }
  let server = createServer();
  timers.sync(data.items);
  powerMonitor.on("suspend", () => timers.checkpoint());
  powerMonitor.on("resume", () => timers.checkpoint());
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
  twitch.start((event) => {
    creator.runtime.event("events", event);
    for (const item of data.items) {
      if (
        item.kind !== "activity" ||
        !item.enabled ||
        !item.config.events[event.type].enabled
      )
        continue;
      const message = { type: "event", event } as const;
      server.activity(item.id, message);
      if (win?.isVisible()) win.webContents.send("activity", item.id, message);
    }
  }, notify);
  demo.start(() => {
    server.publish(true);
    notify();
  });
  const changed = () => {
    syncMeter();
    server.publish(true);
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
    backgroundColor: theme() === "dark" ? "#141517" : "#F5F4F1",
    frame: false,
    show: false,
    icon,
    title: "Overlay Studio",
    webPreferences: {
      additionalArguments: ["--studio-theme=" + theme()],
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  });
  win.webContents.on("will-frame-navigate", (event) => {
    if (
      !event.isMainFrame &&
      !event.url.startsWith("http://localhost:" + data.port + "/p/")
    )
      event.preventDefault();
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
    offCreator();
    creator.runtime.dispose();
    demo.stop();
    meter.stop();
    windows.stop();
    spotify.stop();
    twitch.stop();
    timers.dispose();
    chats.dispose();
    simulations.forEach((provider) => provider.stop());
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
        creator.portChanged();
        const old = server;
        server = replacement;
        online = true;
        error = "";
        await old.close();
      }
    } else if (cmd.type === "language") {
      save({ ...data, language: cmd.language });
      server.publish();
      syncTray();
    } else if (cmd.type === "theme") {
      if (cmd.theme === "system") writeFileSync(follow, "1");
      else {
        save({ ...data, theme: cmd.theme });
        rmSync(follow, { force: true });
      }
      systemTheme = cmd.theme === "system";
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
        server.publish(true);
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
      changed();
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
    } else if (cmd.type === "twitchConnect") {
      save({ ...data, twitchClientId: cmd.clientId });
      twitch.authorize();
    } else if (cmd.type === "twitchBrowser") {
      try {
        if (cmd.page === "console")
          await shell.openExternal(twitchDeveloperConsole);
        else await twitch.openActivation();
      } catch {
        throw Error("Cannot open the system browser.");
      }
    } else if (cmd.type === "twitchDisconnect") {
      twitch.disconnect();
      save({ ...data, twitchClientId: "" });
    } else if (
      cmd.type === "chatControl" ||
      cmd.type === "chatTest" ||
      cmd.type === "chatPin"
    ) {
      const item = data.items.find((i) => i.id === cmd.id);
      if (item?.kind !== "chat") throw Error("Overlay no longer exists.");
      if (cmd.type === "chatControl" && cmd.op === "sync") {
        previewChat = item.id;
        win?.webContents.send("chat", item.id, chats.snapshot(item.id));
      } else if (cmd.type === "chatControl" && cmd.op === "unsubscribe") {
        if (previewChat === item.id) previewChat = undefined;
      } else if (cmd.type === "chatControl" && cmd.op === "open") {
        if (!online) throw Error("Server offline. Check Settings.");
        await shell.openExternal(urlFor(data.port, item.id, item.kind));
      } else {
        if (cmd.type === "chatTest" && !server.sources[item.id])
          throw Error("Waiting for OBS");
        chats.handle(cmd, data.language === "ru");
      }
    } else if (cmd.type === "activityTest" || cmd.type === "activityControl") {
      const item = data.items.find((i) => i.id === cmd.id);
      if (item?.kind !== "activity") throw Error("Overlay no longer exists.");
      if (cmd.type === "activityControl") {
        if (cmd.op === "open") {
          if (!online) throw Error("Server offline. Check Settings.");
          await shell.openExternal(urlFor(data.port, item.id, item.kind));
        } else {
          if (cmd.op === "clear") simulations.get(item.id)?.cancel();
          server.activity(item.id, { type: cmd.op });
        }
      } else {
        if (!item.enabled || !server.sources[item.id])
          throw Error("Waiting for OBS");
        const comboType = eventTypes.find(
          (key) =>
            item.config.events[key].enabled && item.config.events[key].combo,
        );
        if (cmd.scenario === "combo" && (!item.config.combo || !comboType))
          throw Error("Enable combos and select an event type.");
        let simulation = simulations.get(item.id);
        if (!simulation) {
          simulation = new MockStreamEventProvider();
          simulation.start(
            (event) => server.activity(item.id, { type: "event", event }),
            () => {},
          );
          simulations.set(item.id, simulation);
        }
        simulation.run(
          cmd.scenario,
          item.config.comboMin,
          comboType,
          item.config.minDonation,
        );
      }
    } else if (cmd.type === "clockOpen") {
      const item = data.items.find(
        (i) => i.kind === "countdown" && i.id === cmd.id,
      );
      if (!item || !online) throw Error("Server offline. Check Settings.");
      await shell.openExternal(urlFor(data.port, item.id, item.kind));
    } else if (cmd.type !== "read") {
      const items = data.items.slice();
      if (cmd.type === "create") {
        const created = makeItem(cmd.name, cmd.kind);
        if (created.kind === "countdown")
          Object.assign(
            created.config,
            labels(created.config.mode, data.language === "ru"),
          );
        items.unshift(created);
      } else {
        const idx = items.findIndex((i) => i.id === cmd.id),
          item = items[idx];
        if (!item) throw Error("Overlay no longer exists.");
        switch (cmd.type) {
          case "copy":
            if (!online) throw Error("Server offline. Check Settings.");
            clipboard.writeText(urlFor(data.port, item.id, item.kind));
            return state();
          case "config":
            items[idx] = itemSchema.parse({ ...item, config: cmd.config });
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
          case "duplicate": {
            const duplicate = structuredClone(item);
            if (duplicate.kind === "countdown")
              duplicate.config.obs.enabled = false;
            items.unshift({
              ...duplicate,
              name:
                item.name.slice(0, 47) +
                (data.language === "ru" ? " копия" : " copy"),
              id: crypto.randomUUID(),
            });
            break;
          }
        }
      }
      if (items.length > 100) throw Error("Maximum of 100 overlays reached.");
      timers.validate(items);
      save({ ...data, items });
      timers.sync(items);
      chats.sync(items);
      for (const [id, simulation] of simulations) {
        if (!items.some((i) => i.id === id && i.enabled)) {
          simulation.stop();
          simulations.delete(id);
        }
      }
      server.publish(false, cmd.type === "create" ? undefined : cmd.id);
    }
    syncMeter();
    return state();
  }
  let queue = Promise.resolve();
  function checkSender(e: Electron.IpcMainInvokeEvent) {
    if (
      e.sender !== win?.webContents ||
      e.senderFrame !== win.webContents.mainFrame ||
      e.senderFrame.url !== pathToFileURL(entry).href
    )
      throw Error("Invalid sender");
  }
  let creatorQueue = Promise.resolve();
  ipcMain.handle("creator", (e, raw: unknown) => {
    checkSender(e);
    const cmd = commands.parse(raw);
    const result = creatorQueue.then(() => creator.run(cmd));
    creatorQueue = result.then(
      () => {},
      () => {},
    );
    return result;
  });
  ipcMain.handle("clock", (e, id: unknown, input: unknown) => {
    checkSender(e);
    return timers.request(
      z.uuid().parse(id),
      input === undefined ? undefined : commandSchema.parse(input),
    );
  });
  const tests = new Set<string>();
  ipcMain.handle("obs", async (e, key: unknown, input: unknown) => {
    checkSender(e);
    const req = obsRequest.parse(input),
      obs = timers.obs;
    const id =
      key === "connections" && req.op !== "test"
        ? undefined
        : z.uuid().parse(key);
    const item = data.items.find((i) => i.id === id);
    if (id && item?.kind !== "countdown")
      throw Error("Overlay no longer exists.");
    if (req.op === "disconnect") obs.disconnect();
    if (req.op === "connect") {
      const endpoint = req.endpoint;
      const same =
        endpoint.host === data.obsEndpoint.host &&
        endpoint.port === data.obsEndpoint.port;
      if (
        !same &&
        data.items.some((i) => i.kind === "countdown" && i.config.obs.enabled)
      )
        throw Error("Disable transitions before changing server.");
      const password = req.password ?? (same ? obsVault.read() : "");
      if (password && !obsVault.available())
        throw Error("Secure storage unavailable");
      const status = await obs.connect(endpoint, password);
      if (status.connected) {
        if (password) obsVault.write(password);
        else obsVault.remove();
        save({ ...data, obsEndpoint: endpoint });
        notify();
      }
    }
    if (req.op === "refresh") await obs.refresh();
    if (req.op === "test") {
      if (item?.kind !== "countdown") throw Error("Overlay no longer exists.");
      if (tests.has(req.commandId)) throw Error("Check Program in OBS");
      if (JSON.stringify(req.target) !== JSON.stringify(item.config.obs.target))
        throw Error("Target unavailable");
      tests.add(req.commandId);
      const result = await obs.transition(req.target, null, () =>
        data.items.some(
          (i) =>
            i.id === id &&
            i.kind === "countdown" &&
            JSON.stringify(i.config.obs.target) === JSON.stringify(req.target),
        ),
      );
      if (result.status !== "succeeded") throw Error(result.reason);
    }
    notify();
    return obs.status;
  });
  ipcMain.handle("importSound", (e) => {
    checkSender(e);
    return importSound(sounds);
  });
  ipcMain.handle("sound", (e, name: unknown) => {
    checkSender(e);
    return readFile(join(sounds, soundFile.parse(name)));
  });
  ipcMain.handle("studio", (e, input: unknown) => {
    checkSender(e);
    const cmd = action.parse(input);
    const result = queue.then(() => handle(cmd));
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  });
  nativeTheme.on("updated", () => {
    if (systemTheme) notify();
  });
  win.once("ready-to-show", show);
  await win.loadFile(entry);
}
