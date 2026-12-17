//! Network Relevancy / Interest Grid & Idempotent Atomic Local-First Storage.
//! (Interest Grid is scoped strictly to network/sync relevancy, not physics/collision.)

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

#[derive(Debug, Clone, Copy)]
pub struct InterestRegion {
    pub center_x: f32,
    pub center_y: f32,
    pub half_width: f32,
    pub half_height: f32,
}

pub struct NetworkInterestGrid {
    cell_size: f32,
    cells: HashMap<(i32, i32), HashSet<String>>,
    node_cell: HashMap<String, (i32, i32)>,
}

impl NetworkInterestGrid {
    pub fn new(cell_size: f32) -> Self {
        assert!(cell_size.is_finite() && cell_size > 0.0);
        Self {
            cell_size,
            cells: HashMap::new(),
            node_cell: HashMap::new(),
        }
    }

    fn cell_for(&self, x: f32, y: f32) -> (i32, i32) {
        ((x / self.cell_size).floor() as i32, (y / self.cell_size).floor() as i32)
    }

    pub fn upsert(&mut self, node_id: &str, x: f32, y: f32) {
        let next = self.cell_for(x, y);
        if let Some(&prev) = self.node_cell.get(node_id) {
            if prev == next {
                return;
            }
            if let Some(bucket) = self.cells.get_mut(&prev) {
                bucket.remove(node_id);
                if bucket.is_empty() {
                    self.cells.remove(&prev);
                }
            }
        }
        self.cells.entry(next).or_default().insert(node_id.to_owned());
        self.node_cell.insert(node_id.to_owned(), next);
    }

    pub fn query_relevant(&self, region: InterestRegion) -> Vec<String> {
        let (min_x, min_y) = self.cell_for(
            region.center_x - region.half_width,
            region.center_y - region.half_height,
        );
        let (max_x, max_y) = self.cell_for(
            region.center_x + region.half_width,
            region.center_y + region.half_height,
        );
        let mut out = Vec::new();
        for cx in min_x..=max_x {
            for cy in min_y..=max_y {
                if let Some(bucket) = self.cells.get(&(cx, cy)) {
                    out.extend(bucket.iter().cloned());
                }
            }
        }
        out.sort();
        out
    }
}

/// Canonical SQLite schema DDL for local-first board persistence.
pub const SQLITE_SCHEMA_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS boards (
  board_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS edges (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  payload_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);
"#;

/// Idempotent atomic local-first JSON store:
/// - Cleans up stale partial lock files (>30s old)
/// - Writes to a sibling `.tmp` file and atomically renames into place
pub struct AtomicBoardStore {
    path: PathBuf,
}

impl AtomicBoardStore {
    pub fn new(path: impl AsRef<Path>) -> Self {
        Self {
            path: path.as_ref().to_path_buf(),
        }
    }

    fn lock_path(&self) -> PathBuf {
        self.path.with_extension("json.lock")
    }

    fn temp_path(&self) -> PathBuf {
        self.path.with_extension("json.tmp")
    }

    fn cleanup_stale_lock(&self) -> io::Result<()> {
        let lock = self.lock_path();
        if let Ok(meta) = fs::metadata(&lock) {
            if let Ok(modified) = meta.modified() {
                if let Ok(age) = SystemTime::now().duration_since(modified) {
                    if age > Duration::from_secs(30) {
                        let _ = fs::remove_file(&lock);
                    }
                }
            }
        }
        Ok(())
    }

    pub fn write_atomic(&self, json_bytes: &[u8]) -> io::Result<()> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)?;
        }
        self.cleanup_stale_lock()?;
        let lock = self.lock_path();
        fs::write(&lock, b"locked")?;

        let tmp = self.temp_path();
        let write_result = fs::write(&tmp, json_bytes).and_then(|_| fs::rename(&tmp, &self.path));
        let _ = fs::remove_file(&lock);
        write_result
    }

    pub fn read_all(&self) -> io::Result<Option<Vec<u8>>> {
        if !self.path.exists() {
            return Ok(None);
        }
        fs::read(&self.path).map(Some)
    }
}
