import { it, expect, afterEach } from "vitest";
import { WebSocketServer } from "ws";
import { ObsAdapter } from "../desktop/obs";
import { defaults } from "../shared/countdown";
import { CountdownEngine } from "../desktop/countdown";
const clean: (() => void)[] = [];
afterEach(() => {
  while (clean.length) clean.pop()!();
});
async function setup() {
  const ws = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise((resolve) => ws.once("listening", resolve));
  const port = (ws.address() as { port: number }).port;
  const source = { name: "Start", uuid: "a", collection: "A" },
    target = { ...source, name: "Game", uuid: "b" };
  const env = {
    collection: "A",
    current: source,
    scenes: [source, target],
    requests: 0,
    fail: "",
  };
  ws.on("connection", (s) => {
    s.send(
      JSON.stringify({
        op: 0,
        d: { obsWebSocketVersion: "5.5.0", rpcVersion: 1 },
      }),
    );
    s.on("message", (raw) => {
      const { op, d } = JSON.parse(raw.toString());
      if (op === 1)
        return s.send(
          JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }),
        );
      const { requestId, requestType, requestData } = d;
      const responses: Record<string, unknown> = {
        GetSceneCollectionList: { currentSceneCollectionName: env.collection },
        GetSceneList: {
          scenes: env.scenes.map((x) => ({
            sceneName: x.name,
            sceneUuid: x.uuid,
          })),
        },
        GetCurrentProgramScene: {
          currentProgramSceneName: env.current.name,
          currentProgramSceneUuid: env.current.uuid,
        },
        SetCurrentProgramScene: {},
      };
      responses.GetVersion = {
        obsVersion: "31",
        availableRequests: Object.keys(responses),
      };
      let code = 100;
      if (requestType === "SetCurrentProgramScene") {
        env.requests++;
        expect(requestData.sceneUuid).toBe("b");
        if (env.fail === "lost") return s.terminate();
        if (env.fail === "reject") code = 600;
        else env.current = target;
      }
      s.send(
        JSON.stringify({
          op: 7,
          d: {
            requestId,
            requestType,
            requestStatus: { result: code === 100, code },
            responseData: responses[requestType],
          },
        }),
      );
    });
  });
  const obs = new ObsAdapter();
  clean.push(() => {
    obs.disconnect();
    ws.clients.forEach((c) => c.terminate());
    ws.close();
  });
  await obs.connect({ host: "127.0.0.1", port }, "");
  return { obs, env, target, source, port };
}
it.each([
  "success",
  "lost",
  "reject",
  "current",
  "removed",
  "collection",
  "manual",
  "cancel",
])("handles %s with no repeat", async (scenario) => {
  const { obs, env, target, source } = await setup();
  expect(obs.status.connected).toBe(true);
  if (scenario === "current") env.current = target;
  if (scenario === "manual")
    env.current = { ...target, uuid: "c", name: "Away" };
  if (scenario === "removed") env.scenes.pop();
  if (scenario === "collection") env.collection = "B";
  env.fail = scenario;
  const result = await obs.transition(
    target,
    source,
    () => scenario !== "cancel",
  );
  expect(result.status).toBe(
    (
      {
        success: "succeeded",
        lost: "unknown",
        reject: "failed",
        current: "succeeded",
        cancel: "cancelled",
      } as Record<string, string>
    )[scenario] ?? "skipped",
  );
  expect(env.requests).toBe(
    ["success", "lost", "reject"].includes(scenario) ? 1 : 0,
  );
});
it("persists sending before dispatch, cancels delays and disarms on restore", async () => {
  const { source, target } = await setup();
  let record: unknown;
  const time = { mono: 0, wall: 1700000000000 },
    id = crypto.randomUUID();
  const open = () =>
    new CountdownEngine(
      id,
      {
        ...defaults,
        duration: 1,
        obs: { enabled: true, target, delay: 1, guard: true },
      },
      () => time,
      (r) => {
        record = structuredClone(r);
      },
      record,
    );
  const engine = open();
  const start = () =>
    engine.command(
      {
        op: "start",
        withOBS: true,
        commandId: crypto.randomUUID(),
        expectedRevision: engine.revision,
      },
      source,
    );
  start();
  expect(open().snapshot().armed).toBe(false);
  time.mono += 1000;
  engine.snapshot();
  expect(engine.takeDue()).toBeUndefined();
  engine.command({
    op: "reset",
    commandId: crypto.randomUUID(),
    expectedRevision: engine.revision,
  });
  time.mono += 2000;
  expect(engine.takeDue()).toBeUndefined();
  start();
  time.mono += 2200;
  engine.snapshot();
  const log = engine.takeDue()!;
  expect(log.status).toBe("pending");
  expect(engine.takeDue()).toBeUndefined();
  engine.mark(log, "sending");
  expect(open().action?.status).toBe("unknown");
});
it("reconnects after losing a response without repeating the previous action", async () => {
  const { obs, target, source, env, port } = await setup();
  env.fail = "lost";
  const action = await obs.transition(target, source, () => true);
  expect(action.status).toBe("unknown");
  env.fail = "";
  env.current = target;
  const next = await obs.connect({ host: "127.0.0.1", port }, "");
  expect(next.current).toEqual(target);
  expect(env.requests).toBe(1);
});
it("serializes concurrent switches and verifies the source again", async () => {
  const { obs, target, source, env } = await setup();
  await expect(obs.source(target)).resolves.toEqual(source);
  const results = await Promise.all([
    obs.transition(target, source, () => true),
    obs.transition(target, source, () => true),
  ]);
  expect(results.map((x) => x.reason)).toEqual([
    "Program confirmed",
    "Already active",
  ]);
  expect(env.requests).toBe(1);
  env.scenes = [];
  await expect(obs.source(target)).rejects.toThrow("Target unavailable");
  obs.disconnect();
  expect((await obs.transition(target, null, () => true)).status).toBe(
    "skipped",
  );
  expect(env.requests).toBe(1);
});
it("only dispatches a manual finish with explicit permission for that run", async () => {
  const { target, source } = await setup();
  const engine = new CountdownEngine(
    crypto.randomUUID(),
    { ...defaults, obs: { enabled: true, target, guard: true, delay: 0 } },
    () => ({ mono: 0, wall: 0 }),
    () => {},
  );
  for (const withOBS of [false, true]) {
    const { revision } = engine.command(
      {
        op: "start",
        commandId: crypto.randomUUID(),
        expectedRevision: engine.revision,
        withOBS: true,
      },
      source,
    );
    const finish = {
      op: "finish" as const,
      commandId: crypto.randomUUID(),
      expectedRevision: revision,
      confirm: true,
      withOBS,
    };
    const frame = engine.command(finish);
    expect(engine.command(finish)).toEqual(frame);
    expect(Boolean(engine.takeDue())).toBe(withOBS);
    expect(engine.takeDue()).toBeUndefined();
  }
});
it("cancels the delay on disable, cancellation or a fresh run", async () => {
  const { target, source } = await setup();
  const t = { mono: 0, wall: 0 };
  for (const op of ["disable", "cancel", "start"] as const) {
    const engine = new CountdownEngine(
      crypto.randomUUID(),
      {
        ...defaults,
        duration: 1,
        obs: { enabled: true, target, guard: true, delay: 30 },
      },
      () => t,
      () => {},
    );
    engine.command(
      {
        op: "start",
        commandId: crypto.randomUUID(),
        expectedRevision: 0,
        withOBS: true,
      },
      source,
    );
    t.mono += 1500;
    engine.snapshot();
    if (op === "disable") engine.configure(defaults);
    else
      engine.command({
        op,
        commandId: crypto.randomUUID(),
        expectedRevision: engine.revision,
      });
    t.mono += 60000;
    expect(engine.takeDue()).toBeUndefined();
    expect(engine.journal[0].status).toBe("cancelled");
  }
});
