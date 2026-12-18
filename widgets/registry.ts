import { definition } from "./schema";
import { renderers } from "./renderers";
import { MusicSettings } from "./MusicSettings";
export const widgets = {
  music: {
    ...definition,
    preview: renderers.music,
    renderer: renderers.music,
    editor: MusicSettings,
  },
};
