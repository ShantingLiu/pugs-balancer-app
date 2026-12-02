/** Shared keyboard shortcut helpers and platform modifier labels. */

export const isMacPlatform =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

export const MOD_KEY_LABEL = isMacPlatform ? "⌘" : "Ctrl";

/** Returns true when keyboard focus is inside a text input or editable surface. */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  ) {
    return true;
  }
  return Boolean(el.closest("[contenteditable='true']"));
}

/** Returns true when a modal Dialog or AlertDialog is currently open. */
export function hasOpenModal(): boolean {
  return Boolean(
    document.querySelector(
      '[data-slot="dialog-content"], [data-slot="alert-dialog-content"]'
    )
  );
}

export interface ShortcutDefinition {
  keys: readonly string[];
  label: string;
  section: "Workspace" | "Roster" | "General";
}

export const APP_SHORTCUTS: readonly ShortcutDefinition[] = [
  { keys: [MOD_KEY_LABEL, "B"], label: "Balance / reshuffle teams", section: "Workspace" },
  { keys: ["1"], label: "Switch to Balance tab", section: "Workspace" },
  { keys: ["2"], label: "Switch to Draft tab", section: "Workspace" },
  { keys: ["3"], label: "Switch to Timeline tab", section: "Workspace" },
  { keys: ["C"], label: "Copy custom game code", section: "Workspace" },
  { keys: ["/"], label: "Focus player search", section: "Roster" },
  { keys: [MOD_KEY_LABEL, "K"], label: "Focus player search", section: "Roster" },
  { keys: [MOD_KEY_LABEL, "Shift", "L"], label: "Toggle Light / Dark theme", section: "General" },
  { keys: ["?"], label: "Open keyboard shortcuts", section: "General" },
];
