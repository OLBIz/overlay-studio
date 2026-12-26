import { useLayoutEffect, useRef } from "react";
type Option = { label: string; run: () => void };
export type MenuState = {
  x: number;
  y: number;
  name: string;
  options: Option[];
  anchor: HTMLElement;
};
export function ContextMenu({
  menu,
  close,
}: {
  menu: MenuState;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showPopover();
    const rect = node.getBoundingClientRect();
    node.style.left =
      Math.max(8, Math.min(innerWidth - rect.width - 8, menu.x)) + "px";
    node.style.top =
      Math.max(8, Math.min(innerHeight - rect.height - 8, menu.y)) + "px";
    node.querySelector("button")?.focus({ preventScroll: true });
    const hide = () => node.hidePopover();
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("resize", hide);
      node.hidePopover();
    };
  }, [menu]);
  return (
    <div
      ref={ref}
      popover="auto"
      role="menu"
      aria-label={menu.name}
      className="studio-popup options context-menu"
      onToggle={(e) => {
        if (e.newState === "closed") close();
      }}
      onKeyDown={(e) => {
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
        const current = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        if (e.key === "Escape") {
          menu.anchor.focus({ preventScroll: true });
          close();
          return;
        }
        if (e.key === "Tab") {
          close();
          return;
        }
        const idx = (
          {
            Home: 0,
            End: buttons.length - 1,
            ArrowDown: current + 1,
            ArrowUp: current - 1,
          } as Record<string, number>
        )[e.key];
        if (idx !== undefined) {
          e.preventDefault();
          buttons[(idx + buttons.length) % buttons.length].focus();
        }
      }}
    >
      {menu.options.map((o) => (
        <button
          type="button"
          key={o.label}
          role="menuitem"
          onClick={() => {
            close();
            o.run();
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
