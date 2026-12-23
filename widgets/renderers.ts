import { Countdown } from "./Countdown";
import { StreamActivity } from "./StreamActivity";
import { NowPlaying } from "./NowPlaying";
import { StreamChat } from "./StreamChat";
export const renderers = {
  countdown: Countdown,
  music: NowPlaying,
  activity: StreamActivity,
  chat: StreamChat,
};
