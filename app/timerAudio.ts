import { create } from "zustand";
import type { Cue } from "../shared/countdown";
export const useCue = create<{ status: string }>(() => ({
  status: "Enable audio in Overlay Studio",
}));
let audio: AudioContext | undefined;
export async function playCue({ output, volume, finish }: Cue, unlock = false) {
  const status = (s: string) => useCue.setState({ status: s });
  try {
    const ctx = (audio ??= new AudioContext());
    if (unlock) await ctx.resume();
    if (ctx.state !== "running") {
      status("Enable audio in Overlay Studio");
      return;
    }
    if ("setSinkId" in ctx)
      await (
        ctx as AudioContext & { setSinkId: (value: string) => Promise<void> }
      ).setSinkId(output);
    else if (output) throw Error();
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      start = ctx.currentTime;
    osc.type = "sine";
    osc.frequency.value = finish ? 880 : 660;
    const duration = finish ? 0.52 : 0.13;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume * 0.28, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(start + duration);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    status("Audio ready");
  } catch {
    status("Output unavailable. Choose another device.");
  }
}
