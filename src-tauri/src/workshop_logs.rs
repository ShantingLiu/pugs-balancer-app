use serde::Serialize;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;
use tauri::Manager;

const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024; // 5 MB safety limit

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LatestWorkshopLog {
  pub path: String,
  pub filename: String,
  pub modified_ms: u64,
  pub content: String,
}

fn resolve_workshop_dir(
  app: &tauri::AppHandle,
  custom_dir: Option<String>,
) -> Result<PathBuf, String> {
  if let Some(dir) = custom_dir {
    let trimmed = dir.trim();
    if !trimmed.is_empty() {
      return Ok(PathBuf::from(trimmed));
    }
  }

  let docs = app
    .path()
    .document_dir()
    .map_err(|e| format!("Failed to locate Documents folder: {e}"))?;
  Ok(docs.join("Overwatch").join("Workshop"))
}

fn is_log_file(path: &std::path::Path) -> bool {
  let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
    return false;
  };
  matches!(ext.to_ascii_lowercase().as_str(), "txt" | "log" | "csv")
}

#[tauri::command]
pub fn scan_latest_workshop_log(
  app: tauri::AppHandle,
  custom_dir: Option<String>,
) -> Result<Option<LatestWorkshopLog>, String> {
  let workshop_dir = resolve_workshop_dir(&app, custom_dir)?;
  if !workshop_dir.exists() || !workshop_dir.is_dir() {
    return Ok(None);
  }

  let entries = std::fs::read_dir(&workshop_dir)
    .map_err(|e| format!("Failed to read Workshop folder: {e}"))?;

  let mut latest: Option<(u64, PathBuf)> = None;

  for entry in entries.flatten() {
    let path = entry.path();
    if !path.is_file() || !is_log_file(&path) {
      continue;
    }

    let Ok(metadata) = entry.metadata() else {
      continue;
    };
    if metadata.len() == 0 || metadata.len() > MAX_LOG_BYTES {
      continue;
    }

    let Ok(modified) = metadata.modified() else {
      continue;
    };
    let Ok(duration) = modified.duration_since(UNIX_EPOCH) else {
      continue;
    };
    let modified_ms = duration.as_millis() as u64;

    if latest.as_ref().is_none_or(|(best_ms, _)| modified_ms > *best_ms) {
      latest = Some((modified_ms, path));
    }
  }

  let Some((modified_ms, latest_path)) = latest else {
    return Ok(None);
  };

  let filename = latest_path
    .file_name()
    .map(|n| n.to_string_lossy().into_owned())
    .unwrap_or_default();

  let content = std::fs::read_to_string(&latest_path)
    .map_err(|e| format!("Failed to read Workshop log {filename}: {e}"))?;

  Ok(Some(LatestWorkshopLog {
    path: latest_path.to_string_lossy().into_owned(),
    filename,
    modified_ms,
    content,
  }))
}

#[tauri::command]
pub fn open_workshop_folder(
  app: tauri::AppHandle,
  custom_dir: Option<String>,
) -> Result<String, String> {
  let workshop_dir = resolve_workshop_dir(&app, custom_dir)?;
  std::fs::create_dir_all(&workshop_dir)
    .map_err(|e| format!("Failed to open Workshop folder: {e}"))?;

  #[cfg(target_os = "windows")]
  std::process::Command::new("explorer")
    .arg(&workshop_dir)
    .spawn()
    .map_err(|e| format!("Failed to open Explorer: {e}"))?;

  #[cfg(target_os = "macos")]
  std::process::Command::new("open")
    .arg(&workshop_dir)
    .spawn()
    .map_err(|e| format!("Failed to open Finder: {e}"))?;

  #[cfg(all(unix, not(target_os = "macos")))]
  std::process::Command::new("xdg-open")
    .arg(&workshop_dir)
    .spawn()
    .map_err(|e| format!("Failed to open file manager: {e}"))?;

  Ok(workshop_dir.to_string_lossy().into_owned())
}
