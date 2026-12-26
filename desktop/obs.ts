import { OBSWebSocket, OBSWebSocketError } from "obs-websocket-js/json";
import {
  offline,
  sceneSchema,
  type Scene,
  type ObsStatus,
  type Entry,
  type localOBS,
} from "../shared/countdown";
type Result = { status: Entry["status"]; reason: string };
export const matches = (a: Scene, b: Scene) =>
  a.collection === b.collection &&
  (a.uuid ? a.uuid === b.uuid : a.name === b.name);
const unavailable = "OBS unavailable";
function bounded<T>(client: OBSWebSocket, request: Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    const closed = () => {
      clearTimeout(timeout);
      reject(Error(unavailable));
    };
    const timeout = setTimeout(() => {
      client.off("ConnectionClosed", closed);
      closed();
      void client.disconnect().catch(() => {});
    }, 3500);
    client.once("ConnectionClosed", closed);
    request.then(resolve, reject).finally(() => {
      clearTimeout(timeout);
      client.off("ConnectionClosed", closed);
    });
  });
}
export class ObsAdapter {
  private snapshot: ObsStatus = offline;
  onStatus?: () => void;
  get status() {
    return this.snapshot;
  }
  set status(value: ObsStatus) {
    this.snapshot = value;
    this.onStatus?.();
  }
  private client?: OBSWebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private serial = Promise.resolve();
  private generation = 0;
  private connectedOnce = false;
  disconnect() {
    this.generation++;
    this.connectedOnce = false;
    clearTimeout(this.retry);
    clearTimeout(this.refreshTimer);
    const old = this.client;
    this.client = undefined;
    this.status = offline;
    void old?.disconnect().catch(() => {});
  }
  async connect(endpoint: typeof localOBS, password: string, retry = false) {
    this.disconnect();
    this.connectedOnce = retry;
    const client = (this.client = new OBSWebSocket());
    const lost = () => {
      if (client !== this.client) return;
      this.status = { ...offline, error: unavailable };
      clearTimeout(this.retry);
      if (this.connectedOnce)
        this.retry = setTimeout(
          () => void this.connect(endpoint, password, true),
          5000,
        );
    };
    client.on("ConnectionClosed", lost);
    const reload = () => {
      if (client !== this.client) return;
      clearTimeout(this.refreshTimer);
      this.refreshTimer = setTimeout(
        () => void this.refresh().catch(() => {}),
        160,
      );
    };
    client.on("CurrentSceneCollectionChanging", () => {
      if (client === this.client) {
        this.generation++;
        this.status = offline;
      }
    });
    client.on("CurrentSceneCollectionChanged", reload);
    client.on("SceneListChanged", reload);
    client.on("SceneNameChanged", reload);
    client.on("CurrentProgramSceneChanged", reload);
    try {
      await bounded(
        client,
        client.connect(
          "ws://" + endpoint.host + ":" + endpoint.port,
          password,
          { rpcVersion: 1, eventSubscriptions: 6 },
        ),
      );
      const version = await bounded(client, client.call("GetVersion"));
      if (client !== this.client) return this.status;
      if (
        ![
          "GetSceneCollectionList",
          "GetSceneList",
          "GetCurrentProgramScene",
          "SetCurrentProgramScene",
        ].every((x) => version.availableRequests.includes(x))
      ) {
        this.disconnect();
        return (this.status = {
          ...offline,
          error: "Unsupported OBS WebSocket",
        });
      }
      this.status = { ...offline, version: version.obsVersion };
      await this.refresh();
      this.connectedOnce = true;
    } catch {
      lost();
    }
    return this.status;
  }
  private async current(client: OBSWebSocket, collection: string) {
    const x = await bounded(client, client.call("GetCurrentProgramScene"));
    return sceneSchema.parse({
      name: x.sceneName ?? x.currentProgramSceneName,
      uuid: x.sceneUuid ?? x.currentProgramSceneUuid ?? "",
      collection,
    });
  }
  async refresh() {
    const client = this.client,
      gen = this.generation;
    if (!client) throw Error(unavailable);
    try {
      const { currentSceneCollectionName: collection } = await bounded(
        client,
        client.call("GetSceneCollectionList"),
      );
      const list = await bounded(client, client.call("GetSceneList"));
      const scenes = list.scenes.map((s) =>
        sceneSchema.parse({
          collection,
          name: s.sceneName,
          uuid: s.sceneUuid ?? "",
        }),
      );
      const current = await this.current(client, collection);
      if (client !== this.client || gen !== this.generation)
        throw Error(unavailable);
      return (this.status = {
        ...this.status,
        connected: true,
        error: "",
        scenes,
        current,
      });
    } catch {
      if (client === this.client)
        this.status = { ...offline, error: unavailable };
      throw Error(unavailable);
    }
  }
  async source(target: Scene) {
    const { scenes, current } = await this.refresh();
    if (!scenes.some((s) => matches(target, s)))
      throw Error("Target unavailable");
    return current;
  }
  transition(
    target: Scene,
    source: Scene | null,
    beforeSend: () => boolean,
  ): Promise<Result> {
    const generation = this.generation;
    const run = async (): Promise<Result> => {
      const client = this.client;
      if (!client || !this.status.connected || generation !== this.generation)
        return { status: "skipped", reason: unavailable };
      let sent = false,
        accepted = false;
      try {
        const { scenes, current } = await this.refresh();
        if (current.collection !== target.collection)
          return { status: "skipped", reason: "Collection changed" };
        const goal = scenes.find((s) => matches(target, s));
        if (!goal) return { status: "skipped", reason: "Target unavailable" };
        if (matches(goal, current))
          return { status: "succeeded", reason: "Already active" };
        if (source && !matches(source, current))
          return { status: "skipped", reason: "Program scene changed" };
        if (generation !== this.generation || !beforeSend())
          return { status: "cancelled", reason: "Cancelled" };
        sent = true;
        await bounded(
          client,
          client.call(
            "SetCurrentProgramScene",
            goal.uuid ? { sceneUuid: goal.uuid } : { sceneName: goal.name },
          ),
        );
        accepted = true;
        for (const delay of [0, 150, 400, 850]) {
          if (delay) await new Promise((r) => setTimeout(r, delay));
          if (generation !== this.generation) break;
          const actual = await this.current(client, current.collection);
          if (matches(goal, actual)) {
            this.status = { ...this.status, current: actual };
            return { status: "succeeded", reason: "Program confirmed" };
          }
        }
        return { status: "unknown", reason: "Check Program in OBS" };
      } catch (e) {
        if (!sent) return { status: "skipped", reason: unavailable };
        if (
          !accepted &&
          e instanceof OBSWebSocketError &&
          e.code >= 100 &&
          e.code < 1000
        )
          return { status: "failed", reason: "OBS rejected request" };
        return { status: "unknown", reason: "Check Program in OBS" };
      }
    };
    if (!this.status.connected)
      return Promise.resolve({ status: "skipped", reason: unavailable });
    const result = this.serial.then(run);
    this.serial = result.then(
      () => {},
      () => {},
    );
    return result;
  }
}
