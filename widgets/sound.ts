import type { ActivityConfig, EventType } from "../shared/activity";

export class AlertSound {
  private context?: AudioContext;
  private node?: AudioScheduledSourceNode;
  private revision = 0;
  async play(config: ActivityConfig, type: EventType) {
    this.stop();
    const revision = this.revision;
    const sound = config.events[type].sound;
    if (sound === "Silent" || !config.volume) return;
    const ctx = (this.context ??= new AudioContext());
    await ctx.resume();
    if (revision !== this.revision) return;
    const volume = ctx.createGain();
    volume.connect(ctx.destination);
    volume.gain.value = config.volume;
    if (sound === "Chime" || sound === "Bloom" || sound === "Pulse") {
      const oscillator = ctx.createOscillator(),
        start = ctx.currentTime;
      const frequency = { Chime: 880, Bloom: 523.25, Pulse: 392 }[sound];
      oscillator.frequency.value = frequency;
      oscillator.frequency.setValueAtTime(frequency * 1.5, start + 0.105);
      oscillator.connect(volume);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(config.volume * 0.22, start + 0.018);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
      oscillator.start();
      oscillator.stop(start + 0.6);
      this.node = oscillator;
      return;
    }
    const bytes = window.studio
      ? new Uint8Array(await window.studio.sound(sound)).buffer
      : await (
          await fetch(
            "/sounds/" + location.pathname.split("/").pop() + "/" + sound,
          )
        ).arrayBuffer();
    const decoded = await ctx.decodeAudioData(bytes);
    if (revision !== this.revision) return;
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(volume);
    source.start(0, 0, Math.min(decoded.duration, 30));
    this.node = source;
  }
  stop() {
    this.revision++;
    this.node?.stop();
    this.node = undefined;
  }
  dispose() {
    this.stop();
    void this.context?.close();
    this.context = undefined;
  }
}
