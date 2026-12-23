import { StreamActivity } from "./StreamActivity";
import { NowPlaying } from "./NowPlaying";
import { StreamChat } from "./StreamChat";
export const renderers = {
  music: NowPlaying,
  activity: StreamActivity,
  chat: StreamChat,
};
