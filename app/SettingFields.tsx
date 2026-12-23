import type { ReactNode } from "react";
import { t } from "../shared/i18n";
export function Row({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="prop">
      <span>{t(title)}</span>
      {children}
    </div>
  );
}
export function slider(
  title: string,
  value: number,
  set: (n: number) => void,
  min: number,
  max: number,
  step = 1,
  unit = "",
) {
  return (
    <Row title={title}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{
          background:
            "linear-gradient(to right,var(--accent) " +
            ((value - min) / (max - min)) * 100 +
            "%,var(--track,#39393f) 0%)",
        }}
        aria-label={t(title)}
        onChange={(e) => set(+e.target.value)}
      />
      <output>
        {Number((unit === "%" ? value * 100 : value).toFixed(2))}
        {unit}
      </output>
    </Row>
  );
}
export function textField(
  title: string,
  value: string,
  set: (v: string) => void,
  max = 180,
) {
  return (
    <label className="activity-field">
      {t(title)}
      <input
        className="field"
        maxLength={max}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
