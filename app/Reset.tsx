import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { tr } from "./creator/state";
import { Dialog } from "./creator/Shared";
import { Button } from "./System";
import { t } from "../shared/i18n";
export function Reset({
  apply,
  disabled,
}: {
  apply: () => void;
  disabled?: boolean;
}) {
  const [ask, confirm] = useState(false);
  return (
    <>
      <Button
        className="reset"
        disabled={disabled}
        onClick={() => confirm(true)}
      >
        <RotateCcw />
        {t("Reset to defaults")}
      </Button>
      {ask && (
        <Dialog
          title={tr("Reset this widget?", "Сбросить настройки виджета?")}
          close={() => confirm(false)}
        >
          <p>
            {tr(
              "This replaces the current settings. The OBS URL stays the same.",
              "Текущие параметры будут заменены стандартными. Ссылка OBS сохранится.",
            )}
          </p>
          <div className="cr-line justify-end">
            <Button onClick={() => confirm(false)}>{t("Cancel")}</Button>
            <Button
              disabled={disabled}
              className="remove"
              onClick={() => {
                apply();
                confirm(false);
              }}
            >
              {t("Confirm")}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
