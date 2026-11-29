import { invoke, isTauri } from "@tauri-apps/api/core";

export interface LatestWorkshopLog {
  path: string;
  filename: string;
  modifiedMs: number;
  content: string;
}

/**
 * Reads the most recently modified Workshop log file from
 * Documents/Overwatch/Workshop (desktop app only).
 */
export async function scanLatestWorkshopLog(
  customDir?: string | null
): Promise<LatestWorkshopLog | null> {
  if (!isTauri()) return null;
  return await invoke<LatestWorkshopLog | null>("scan_latest_workshop_log", {
    customDir: customDir ?? null,
  });
}

/** Opens the Overwatch Workshop log folder in Explorer/Finder (desktop app only). */
export async function openWorkshopFolder(
  customDir?: string | null
): Promise<string> {
  if (!isTauri()) {
    throw new Error("Open Workshop Folder is only available in the desktop app");
  }
  return await invoke<string>("open_workshop_folder", {
    customDir: customDir ?? null,
  });
}
