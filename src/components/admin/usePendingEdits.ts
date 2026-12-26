import { useBlocker } from "@tanstack/react-router";

export function usePendingEdits(pending: boolean, name: string) {
  useBlocker({
    disabled: !pending,
    enableBeforeUnload: pending,
    shouldBlockFn: () => !window.confirm(name + " — zmiany nie zostały zapisane. Opuścić edytor?"),
  });
}
