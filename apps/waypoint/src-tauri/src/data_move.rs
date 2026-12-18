//! One-time move of the data folder from the old app identifier to the new one.
//!
//! 2.2.0 changed the identifier from the company-specific one to a neutral one so
//! the public build names no company. Tauri derives the data folder from the
//! identifier (`%APPDATA%\<identifier>`), so without this the first launch of
//! 2.2.0 would open an empty list.
//!
//! Rules:
//! - Runs before any plugin starts, so the SQL plugin opens the moved database.
//! - Copies, never deletes: the old folder stays as it was, as a backup.
//! - Only when the new folder does not exist yet. A new folder that already exists
//!   is never touched, so this runs at most once and never overwrites anything.
//! - Copies into `<new>.moving` first and renames it into place, so a crash
//!   half-way leaves no half-filled folder that would stop a retry.
//! - Any failure is shown and the app stops, rather than opening an empty list
//!   the user might start typing into.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Releases up to 2.1.x used a `com.<organisation>.waypoint` identifier. The old
/// folder is found by that shape rather than by name, so no build carries the
/// old organisation name.
const OLD_PREFIX: &str = "com.";
const OLD_SUFFIX: &str = ".waypoint";

/// Must match `identifier` in `tauri.conf.json`.
pub const NEW_IDENTIFIER: &str = "app.waypoint.checklist";

/// What happened, for the caller to report.
#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// Nothing to do: no old folder, or the new one already exists.
    NotNeeded,
    /// The old folder was copied to the new one.
    Moved,
}

/// `%APPDATA%` on Windows; elsewhere there was never an old folder to move.
fn roaming_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("APPDATA").map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Moves the data folder if needed. Call before `tauri::Builder`.
pub fn run() -> io::Result<Outcome> {
    match roaming_dir() {
        Some(base) => match find_old(&base)? {
            Some(old) => move_between(&old, &base.join(NEW_IDENTIFIER)),
            None => Ok(Outcome::NotNeeded),
        },
        None => Ok(Outcome::NotNeeded),
    }
}

/// The old data folder under `base`: a `com.*.waypoint` folder holding a Waypoint
/// database. If there is more than one, the one whose `checklist.db` changed last.
pub fn find_old(base: &Path) -> io::Result<Option<PathBuf>> {
    if !base.is_dir() {
        return Ok(None);
    }
    let mut best: Option<(std::time::SystemTime, PathBuf)> = None;
    for entry in fs::read_dir(base)? {
        let entry = entry?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if !(name.starts_with(OLD_PREFIX) && name.ends_with(OLD_SUFFIX)) || name == NEW_IDENTIFIER {
            continue;
        }
        let dir = entry.path();
        let db = dir.join("checklist.db");
        let stamp = if db.is_file() {
            fs::metadata(&db)?.modified()?
        } else if dir.join("waypoint.db").is_file() {
            std::time::SystemTime::UNIX_EPOCH
        } else {
            continue;
        };
        if best.as_ref().map_or(true, |(t, _)| stamp > *t) {
            best = Some((stamp, dir));
        }
    }
    Ok(best.map(|(_, dir)| dir))
}

/// The testable part: copies `old` to `new` under the rules above.
pub fn move_between(old: &Path, new: &Path) -> io::Result<Outcome> {
    if new.exists() || !old.is_dir() {
        return Ok(Outcome::NotNeeded);
    }
    let mut staging = new.as_os_str().to_owned();
    staging.push(".moving");
    let staging = PathBuf::from(staging);
    if staging.exists() {
        // Left by an earlier attempt that did not finish; start it again.
        fs::remove_dir_all(&staging)?;
    }
    copy_dir(old, &staging)?;
    fs::rename(&staging, new)?;
    Ok(Outcome::Moved)
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let target = to.join(entry.file_name());
        if kind.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), &target)?;
        }
        // Links are skipped: Waypoint never makes any in its data folder.
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("waypoint-move-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn new_identifier_matches_tauri_conf() {
        let conf = include_str!("../tauri.conf.json");
        assert!(conf.contains(&format!("\"identifier\": \"{NEW_IDENTIFIER}\"")));
    }

    #[test]
    fn copies_everything_and_keeps_the_old_folder() {
        let root = scratch("copy");
        let (old, new) = (root.join("old"), root.join("new"));
        fs::create_dir_all(old.join("backups")).unwrap();
        fs::write(old.join("checklist.db"), b"db").unwrap();
        fs::write(old.join("checklist.db-wal"), b"wal").unwrap();
        fs::write(old.join("backups").join("auto-backup-2026-12-01.json"), b"{}").unwrap();

        assert_eq!(move_between(&old, &new).unwrap(), Outcome::Moved);
        assert_eq!(fs::read(new.join("checklist.db")).unwrap(), b"db");
        assert_eq!(fs::read(new.join("checklist.db-wal")).unwrap(), b"wal");
        assert!(new.join("backups").join("auto-backup-2026-12-01.json").is_file());
        assert!(old.join("checklist.db").is_file(), "the old folder must stay");
        assert!(!root.join("new.moving").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn never_touches_an_existing_new_folder() {
        let root = scratch("exists");
        let (old, new) = (root.join("old"), root.join("new"));
        fs::create_dir_all(&old).unwrap();
        fs::create_dir_all(&new).unwrap();
        fs::write(old.join("checklist.db"), b"old").unwrap();
        fs::write(new.join("checklist.db"), b"new").unwrap();

        assert_eq!(move_between(&old, &new).unwrap(), Outcome::NotNeeded);
        assert_eq!(fs::read(new.join("checklist.db")).unwrap(), b"new");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn finds_the_old_folder_by_shape() {
        let root = scratch("find");
        fs::create_dir_all(root.join("com.someorg.waypoint")).unwrap();
        fs::write(root.join("com.someorg.waypoint").join("checklist.db"), b"db").unwrap();
        fs::create_dir_all(root.join("com.other.thing")).unwrap();
        fs::write(root.join("com.other.thing").join("checklist.db"), b"db").unwrap();
        fs::create_dir_all(root.join("com.empty.waypoint")).unwrap();

        assert_eq!(find_old(&root).unwrap(), Some(root.join("com.someorg.waypoint")));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn nothing_to_do_without_an_old_folder() {
        let root = scratch("none");
        assert_eq!(move_between(&root.join("old"), &root.join("new")).unwrap(), Outcome::NotNeeded);
        assert!(!root.join("new").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn restarts_after_an_unfinished_attempt() {
        let root = scratch("retry");
        let (old, new) = (root.join("old"), root.join("new"));
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("checklist.db"), b"db").unwrap();
        fs::create_dir_all(root.join("new.moving")).unwrap();
        fs::write(root.join("new.moving").join("partial"), b"x").unwrap();

        assert_eq!(move_between(&old, &new).unwrap(), Outcome::Moved);
        assert!(!new.join("partial").exists());
        assert_eq!(fs::read(new.join("checklist.db")).unwrap(), b"db");
        fs::remove_dir_all(&root).unwrap();
    }
}
