"use client";

import * as React from "react";

let lastPointerX = 0;
let lastPointerY = 0;
let initialized = false;

function ensureOriginListener(): void {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;
  const record = (ev: PointerEvent | MouseEvent) => {
    if (ev.clientX > 0 || ev.clientY > 0) {
      lastPointerX = ev.clientX;
      lastPointerY = ev.clientY;
    }
  };
  window.addEventListener("pointerdown", record, { passive: true, capture: true });
}

/**
 * Origin-awareness hook: returns CSS transform-origin coordinates anchored to
 * the user's most recent click/tap point relative to the dialog viewport center.
 */
export function useOriginStyle(active: boolean): React.CSSProperties {
  return React.useMemo(() => {
    ensureOriginListener();
    if (!active || typeof window === "undefined" || (lastPointerX === 0 && lastPointerY === 0)) {
      return {};
    }
    const offsetX = lastPointerX - window.innerWidth / 2;
    const offsetY = lastPointerY - window.innerHeight / 2;
    return {
      "--origin-x": `calc(50% + ${Math.round(offsetX)}px)`,
      "--origin-y": `calc(50% + ${Math.round(offsetY)}px)`,
    } as React.CSSProperties;
  }, [active]);
}
