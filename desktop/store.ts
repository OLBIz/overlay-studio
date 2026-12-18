import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dataSchema, initial, type Data } from "../shared/model";
export class Store {
  warning = "";
  constructor(private file: string) {}
  load(): Data {
    if (existsSync(this.file)) {
      try {
        return dataSchema.parse(JSON.parse(readFileSync(this.file, "utf8")));
      } catch {
        renameSync(this.file, this.file + ".invalid");
        this.warning =
          "Unreadable settings saved as studio.json.invalid. Defaults restored.";
      }
    }
    const data = initial();
    this.save(data);
    return data;
  }
  save(data: Data) {
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(dataSchema.parse(data), null, 2), {
      mode: 0o600,
      flush: true,
    });
    renameSync(tmp, this.file);
  }
}
