import { countdownDefinition } from "../shared/countdown";
import { CountdownSample } from "./Countdown";
import { CountdownEditor } from "../app/CountdownEditor";
import { activityDefinition } from "../shared/activity";
import { ActivityEditor } from "../app/ActivityEditor";
import { ActivitySample } from "./StreamActivity";
import { definition } from "./schema";
import { renderers } from "./renderers";
import { MusicSettings } from "./MusicSettings";
import { chatDefinition } from "../shared/chat";
import { ChatSample } from "./StreamChat";
import { ChatEditor } from "../app/ChatEditor";
export const widgets = {
  countdown: {
    ...countdownDefinition,
    preview: CountdownSample,
    renderer: renderers.countdown,
    editor: CountdownEditor,
  },
  activity: {
    ...activityDefinition,
    preview: ActivitySample,
    renderer: renderers.activity,
    editor: ActivityEditor,
  },
  music: {
    ...definition,
    preview: renderers.music,
    renderer: renderers.music,
    editor: MusicSettings,
  },
  chat: {
    ...chatDefinition,
    preview: ChatSample,
    renderer: renderers.chat,
    editor: ChatEditor,
  },
};
