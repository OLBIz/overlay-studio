import {
  values,
  type Field,
  type Schema,
  type Values,
  type Manifest,
} from "./contracts";
export const fields = (s: Schema) => s.groups.flatMap((g) => g.fields);
export const storesValue = (f: Field) =>
  !["button", "separator", "custom"].includes(f.type);
export function initialValue(f: Field) {
  if (f.default !== undefined) return f.default;
  switch (f.type) {
    case "slider":
    case "number":
      return f.min ?? 0;
    case "toggle":
      return false;
    case "color":
      return "#c4b5fd";
    case "gradient":
      return ["#c4b5fd", "#69daab"];
    case "multiselect":
      return [];
    case "select":
      return f.options?.[0] ?? "";
    case "preset":
      return Object.keys(f.presets ?? {})[0] ?? "";
    case "font":
      return f.options?.[0] ?? "Inter";
    default:
      return "";
  }
}
const hex = /^#[0-9a-f]{6}$/i;
export function valid(f: Field, v: Values[string]) {
  switch (f.type) {
    case "slider":
    case "number": {
      const units = (Number(v) - (f.min ?? 0)) / (f.step ?? 1);
      return (
        typeof v === "number" &&
        v >= (f.min ?? 0) &&
        v <= (f.max ?? 100) &&
        Math.abs(units - Math.round(units)) < 1e-6
      );
    }
    case "color":
      return typeof v === "string" && hex.test(v);
    case "toggle":
      return typeof v === "boolean";
    case "gradient":
      return Array.isArray(v) && v.length === 2 && v.every((c) => hex.test(c));
    case "multiselect":
      return (
        Array.isArray(v) &&
        v.every((k) => f.options?.includes(k)) &&
        new Set(v).size === v.length
      );
    case "select":
    case "font":
      return typeof v === "string" && (!f.options || f.options.includes(v));
    case "preset":
      return typeof v === "string" && Object.hasOwn(f.presets ?? {}, v);
    case "audio":
    case "image":
    case "video":
      return (
        typeof v === "string" &&
        (!v ||
          v === "@instance/" + f.id ||
          (!v.startsWith("@instance/") &&
            !v.includes("..") &&
            !/[:\\]/.test(v)))
      );
    default:
      return (
        storesValue(f) &&
        typeof v === "string" &&
        v.length <= (f.maxLength ?? 8192)
      );
  }
}
export function normalize(
  schema: Schema,
  input: Values,
  free = false,
  strict = false,
) {
  const result: Values = {};
  const known = fields(schema).filter(storesValue);
  const parsed = values.parse(input);
  if (Object.keys(parsed).length > 256 || JSON.stringify(parsed).length > 65536)
    throw Error("Settings too large");
  for (const [k, v] of Object.entries(parsed)) {
    const field = known.find((f) => f.id === k);
    if (field ? valid(field, v) : free) result[k] = v;
    else if (strict) throw Error("Invalid setting: " + k);
  }
  for (const f of known)
    if (!Object.hasOwn(result, f.id)) result[f.id] = initialValue(f);
  if (JSON.stringify(result).length > 65536) throw Error("Settings too large");
  return result;
}
export function configure(
  m: Manifest,
  s: Schema,
  input: Values,
  strict = false,
) {
  return normalize(
    s,
    input,
    m.editor?.mode === "custom" && !m.editor.schema,
    strict,
  );
}
export function checkSettings(m: Manifest, s: Schema) {
  const all = fields(s);
  if (
    all.length > 256 ||
    new Set(all.map((f) => f.id)).size !== all.length ||
    new Set(s.groups.map((g) => g.id)).size !== s.groups.length
  )
    throw Error("Duplicate or too many fields");
  const check = (test?: Field["visibleWhen"]) => {
    if (test && !all.some((f) => f.id === test.field && valid(f, test.equals)))
      throw Error("Invalid condition: " + test.field);
  };
  for (const g of s.groups) check(g.visibleWhen);
  for (const f of all) {
    check(f.visibleWhen);
    check(f.enabledWhen);
    if (["select", "multiselect"].includes(f.type) && !f.options)
      throw Error("Missing options: " + f.id);
    if (f.options && new Set(f.options).size !== f.options.length)
      throw Error("Duplicate options: " + f.id);
    if (f.type === "slider" && (f.max ?? 100) <= (f.min ?? 0))
      throw Error("Invalid slider range: " + f.id);
    if (f.type === "custom" && (m.editor?.mode !== "hybrid" || !f.entry))
      throw Error("Custom fields need a hybrid editor and entry");
    if (storesValue(f) && !valid(f, initialValue(f)))
      throw Error("Invalid default: " + f.id);
    for (const patch of Object.values(f.presets ?? {}))
      configure(m, s, patch, true);
  }
  configure(m, s, {});
}
