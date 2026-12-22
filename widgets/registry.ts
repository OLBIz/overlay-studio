import { activityDefinition } from "../shared/activity";
import { ActivityEditor } from "../app/ActivityEditor";
import { ActivitySample } from "./StreamActivity";
import { definition } from "./schema";
import { renderers } from "./renderers";
import { MusicSettings } from "./MusicSettings";
export const widgets = {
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
};
