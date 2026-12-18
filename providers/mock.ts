import {
  empty,
  position,
  type MusicProvider,
  type Playback,
} from "../shared/model";
const songs = [
  ["Afterglow", "Mira Vale", "Violet Hours", 228000, "violet"],
  ["Solar Drift", "North Avenue", "Postcards", 192000, "solar"],
  ["Glass Tides", "Arden Lake", "In Motion", 261000, "tides"],
] as const;
export type DemoAction = "next" | "long" | "pause" | "resume" | "none";
export class MockMusicProvider implements MusicProvider {
  readonly id = "demo";
  private index = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private changed = () => {};
  current = this.song(69000);
  private song(positionMs = 0): Playback {
    const [title, artist, album, durationMs, key] = songs[this.index];
    return {
      ...empty(this.id),
      title,
      artist,
      album,
      durationMs,
      positionMs,
      trackId: key,
      artworkUrl: "./" + key + ".webp",
      isPlaying: true,
    };
  }
  start(fn: () => void) {
    this.changed = fn;
    this.schedule();
  }
  private schedule() {
    clearTimeout(this.timer);
    if (this.current.isPlaying)
      this.timer = setTimeout(
        () => this.run("next"),
        Math.max(0, this.current.durationMs - position(this.current)),
      );
  }
  run(op: DemoAction) {
    if (op === "next") {
      this.index = (this.index + 1) % songs.length;
      this.current = this.song();
    } else if (op === "none") this.current = empty(this.id);
    else if (op === "long")
      this.current = {
        ...this.song(12000),
        trackId: "long",
        title:
          "The Last Train Through the Mountains at Midnight (Extended Version)",
      };
    else if (!this.current.trackId) this.current = this.song();
    else
      this.current = {
        ...this.current,
        positionMs: position(this.current),
        lastUpdated: Date.now(),
        isPlaying: op === "resume",
      };
    this.schedule();
    this.changed();
  }
  stop() {
    clearTimeout(this.timer);
    this.changed = () => {};
  }
}
