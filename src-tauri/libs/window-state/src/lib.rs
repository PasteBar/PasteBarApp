// Copyright 2021 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT

use bitflags::bitflags;
use serde::{Deserialize, Serialize};
use tauri::{
  plugin::{Builder as PluginBuilder, TauriPlugin},
  LogicalSize, Manager, PhysicalPosition, PhysicalSize, RunEvent, Runtime, Window,
  WindowEvent,
};

use std::{
  collections::{HashMap, HashSet},
  fs::{create_dir_all, rename, write},
  sync::Mutex,
};

mod cmd;

pub const STATE_FILENAME: &str = ".windows-state";

/// A minimized window reports a size of about 160x28, which earlier versions saved
const MIN_SAVED_SIZE: LogicalSize<f64> = LogicalSize {
  width: 200.,
  height: 100.,
};

#[derive(Debug, thiserror::Error)]
pub enum Error {
  #[error(transparent)]
  Io(#[from] std::io::Error),
  #[error(transparent)]
  Tauri(#[from] tauri::Error),
  #[error(transparent)]
  TauriApi(#[from] tauri::api::Error),
  #[error(transparent)]
  Bincode(#[from] Box<bincode::ErrorKind>),
}

pub type Result<T> = std::result::Result<T, Error>;

bitflags! {
    #[derive(Clone, Copy, Debug)]
    pub struct StateFlags: u32 {
        const SIZE        = 1 << 0;
        const POSITION    = 1 << 1;
        const MAXIMIZED   = 1 << 2;
        const VISIBLE     = 1 << 3;
        const DECORATIONS = 1 << 4;
        const FULLSCREEN  = 1 << 5;
    }
}

impl Default for StateFlags {
  fn default() -> Self {
    Self::all()
  }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
struct WindowState {
  width: f64,
  height: f64,
  x: i32,
  y: i32,
  // Earlier versions also saved the position of a maximized window in x and y, and the one
  // before it here. Now they are the same.
  prev_x: i32,
  prev_y: i32,
  maximized: bool,
  visible: bool,
  // decorated: bool,
  fullscreen: bool,
}

impl Default for WindowState {
  fn default() -> Self {
    Self {
      width: Default::default(),
      height: Default::default(),
      x: Default::default(),
      y: Default::default(),
      prev_x: Default::default(),
      prev_y: Default::default(),
      maximized: Default::default(),
      visible: true,
      // decorated: true,
      fullscreen: Default::default(),
    }
  }
}

impl WindowState {
  fn usable_size(&self) -> Option<LogicalSize<f64>> {
    (self.width >= MIN_SAVED_SIZE.width && self.height >= MIN_SAVED_SIZE.height)
      .then(|| LogicalSize::new(self.width, self.height))
  }
}

struct WindowStateCache {
  states: Mutex<HashMap<String, WindowState>>,
  denylist: HashSet<String>,
}

impl WindowStateCache {
  // Never ask a window anything while the states are locked. It answers on the main thread,
  // which may be waiting for the states.
  fn get(&self, label: &str) -> Option<WindowState> {
    self.states.lock().unwrap().get(label).cloned()
  }

  fn set(&self, label: &str, state: WindowState) {
    self.states.lock().unwrap().insert(label.into(), state);
  }

  fn write_to_disk<R: Runtime>(&self, app: &tauri::AppHandle<R>) -> Result<()> {
    if let Some(app_dir) = app.path_resolver().app_config_dir() {
      create_dir_all(&app_dir)?;

      // Replaced at once, so that the old file stays if PasteBar is closed while writing.
      // Locked until the end, because two windows can be saved at the same time.
      let states = self.states.lock().unwrap();
      let new_path = app_dir.join(format!("{}.new", STATE_FILENAME));
      write(&new_path, bincode::serialize(&*states)?)?;
      rename(new_path, app_dir.join(STATE_FILENAME))?;
    }
    Ok(())
  }
}

pub trait AppHandleExt {
  /// Saves all open windows state to disk
  fn save_window_state(&self, flags: StateFlags) -> Result<()>;
  /// The saved inner size, also when the window does not exist yet
  fn saved_window_size(&self, label: &str) -> Option<LogicalSize<f64>>;
  /// Saves the inner size of a window that this plugin does not track
  fn save_window_size(&self, label: &str, size: LogicalSize<f64>) -> Result<()>;
}

impl<R: Runtime> AppHandleExt for tauri::AppHandle<R> {
  fn save_window_state(&self, flags: StateFlags) -> Result<()> {
    let cache = self.state::<WindowStateCache>();
    let labels: Vec<String> = cache.states.lock().unwrap().keys().cloned().collect();

    for label in labels {
      if cache.denylist.contains(&label) {
        continue;
      }
      if let (Some(window), Some(mut state)) = (self.get_window(&label), cache.get(&label)) {
        // Fails when the window is being closed. The others still have to be saved.
        if window.update_state(&mut state, flags).is_ok() {
          cache.set(&label, state);
        }
      }
    }

    cache.write_to_disk(self)
  }

  fn saved_window_size(&self, label: &str) -> Option<LogicalSize<f64>> {
    let cache = self.state::<WindowStateCache>();
    cache.get(label).and_then(|state| state.usable_size())
  }

  fn save_window_size(&self, label: &str, size: LogicalSize<f64>) -> Result<()> {
    let cache = self.state::<WindowStateCache>();
    let mut state = cache.get(label).unwrap_or_default();
    state.width = size.width;
    state.height = size.height;
    cache.set(label, state);
    cache.write_to_disk(self)
  }
}

pub trait WindowExt {
  /// Restores this window state from disk
  fn restore_state(&self, flags: StateFlags) -> tauri::Result<()>;
}

impl<R: Runtime> WindowExt for Window<R> {
  fn restore_state(&self, flags: StateFlags) -> tauri::Result<()> {
    debug_output(|| {
      println!("Restoring state for window {}", self.label());
    });
    let cache = self.state::<WindowStateCache>();

    if let Some(state) = cache.get(self.label()) {
      // avoid restoring the default zeroed state
      if state == WindowState::default() {
        return Ok(());
      }

      if flags.contains(StateFlags::SIZE) {
        if let Some(size) = state.usable_size() {
          self.set_size(size)?;
        }
      }

      if flags.contains(StateFlags::POSITION) {
        let position = if state.maximized {
          PhysicalPosition::new(state.prev_x, state.prev_y)
        } else {
          PhysicalPosition::new(state.x, state.y)
        };

        let is_reachable = self.available_monitors()?.iter().any(|monitor| {
          is_title_bar_reachable(
            position,
            state.width * monitor.scale_factor(),
            *monitor.position(),
            *monitor.size(),
            monitor.scale_factor(),
          )
        });

        if is_reachable {
          // Moving to a monitor with another scale factor resizes the window, which can move
          // it again. The second time it already has the right size.
          self.set_position(position)?;
          self.set_position(position)?;
        } else {
          // The monitor is gone, or the window was saved while it was minimized
          if let (Some(size), Some(monitor)) = (state.usable_size(), self.current_monitor()?) {
            let available = monitor.size().to_logical::<f64>(monitor.scale_factor());
            let (max_width, max_height) = (available.width * 0.9, available.height * 0.9);

            // Otherwise the title bar of a large window would be above the monitor
            if size.width > max_width || size.height > max_height {
              self.set_size(LogicalSize::new(
                size.width.min(max_width),
                size.height.min(max_height),
              ))?;
            }
          }
          self.center()?;
        }
      }

      if flags.contains(StateFlags::MAXIMIZED) && state.maximized {
        self.maximize()?;
      }

      if flags.contains(StateFlags::FULLSCREEN) {
        self.set_fullscreen(state.fullscreen)?;
      }
    } else {
      let mut state = WindowState::default();
      self.update_state(&mut state, flags)?;
      cache.set(self.label(), state);
    }

    Ok(())
  }
}

trait WindowExtInternal {
  fn update_state(&self, state: &mut WindowState, flags: StateFlags) -> tauri::Result<()>;
}

impl<R: Runtime> WindowExtInternal for Window<R> {
  fn update_state(&self, state: &mut WindowState, flags: StateFlags) -> tauri::Result<()> {
    // Windows moves a minimized window to -32000, -32000 and makes it tiny. Keep what was
    // saved before.
    if self.is_minimized()? {
      return Ok(());
    }

    let is_maximized = self.is_maximized()?;
    let is_fullscreen = self.is_fullscreen()?;

    if flags.contains(StateFlags::MAXIMIZED) {
      state.maximized = is_maximized;
    }

    if flags.contains(StateFlags::FULLSCREEN) {
      state.fullscreen = is_fullscreen;
    }

    if flags.contains(StateFlags::VISIBLE) {
      state.visible = self.is_visible()?;
    }

    // The size and position to go back to from a maximized window
    if is_maximized || is_fullscreen {
      return Ok(());
    }

    if flags.contains(StateFlags::SIZE) {
      // Not the scale factor of the monitor: a hidden window can be on none
      let size = self.inner_size()?.to_logical::<f64>(self.scale_factor()?);

      if size.width >= MIN_SAVED_SIZE.width && size.height >= MIN_SAVED_SIZE.height {
        state.width = size.width;
        state.height = size.height;
      }
    }

    if flags.contains(StateFlags::POSITION) {
      let position = self.outer_position()?;
      state.x = position.x;
      state.y = position.y;
      state.prev_x = position.x;
      state.prev_y = position.y;
    }

    Ok(())
  }
}

#[derive(Default)]
pub struct Builder {
  denylist: HashSet<String>,
  skip_initial_state: HashSet<String>,
  state_flags: StateFlags,
}

impl Builder {
  pub fn new() -> Self {
    Self::default()
  }

  /// Sets the state flags to control what state gets restored and saved.
  pub fn with_state_flags(mut self, flags: StateFlags) -> Self {
    self.state_flags = flags;
    self
  }

  /// Sets a list of windows that shouldn't be tracked and managed by this plugin
  /// for example splash screen windows.
  pub fn with_denylist(mut self, denylist: &[&str]) -> Self {
    self.denylist = denylist.iter().map(|l| l.to_string()).collect();
    self
  }

  /// Adds the given window label to a list of windows to skip initial state restore.
  pub fn skip_initial_state(mut self, label: &str) -> Self {
    self.skip_initial_state.insert(label.into());
    self
  }

  pub fn build<R: Runtime>(self) -> TauriPlugin<R> {
    let flags = self.state_flags;
    let denylist = self.denylist.clone();
    PluginBuilder::new("window-state")
      .invoke_handler(tauri::generate_handler![
        cmd::save_window_state,
        cmd::restore_state
      ])
      .setup(move |app| {
        let states: HashMap<String, WindowState> =
          if let Some(app_dir) = app.path_resolver().app_config_dir() {
            let state_path = app_dir.join(STATE_FILENAME);
            if state_path.exists() {
              tauri::api::file::read_binary(state_path)
                .map_err(Error::TauriApi)
                .and_then(|state| bincode::deserialize(&state).map_err(Into::into))
                .unwrap_or_default()
            } else {
              Default::default()
            }
          } else {
            Default::default()
          };
        app.manage(WindowStateCache {
          states: Mutex::new(states),
          denylist,
        });
        Ok(())
      })
      .on_webview_ready(move |window| {
        if self.denylist.contains(window.label()) {
          return;
        }

        if !self.skip_initial_state.contains(window.label()) {
          let _ = window.restore_state(self.state_flags);
        }

        // insert a default state if this window should be tracked and
        // the disk cache doesn't have a state for it
        window
          .state::<WindowStateCache>()
          .states
          .lock()
          .unwrap()
          .entry(window.label().to_string())
          .or_default();

        let window_clone = window.clone();
        let flags = self.state_flags;

        window.on_window_event(move |e| {
          if let WindowEvent::CloseRequested { .. } = e {
            let cache = window_clone.state::<WindowStateCache>();
            if let Some(mut state) = cache.get(window_clone.label()) {
              if window_clone.update_state(&mut state, flags).is_ok() {
                cache.set(window_clone.label(), state);
              }
            }
          }
        });
      })
      .on_event(move |app, event| {
        if let RunEvent::Exit = event {
          let _ = app.save_window_state(flags);
        }
      })
      .build()
  }
}

/// Whether enough of the top of the window is on the monitor to move the window with it.
fn is_title_bar_reachable(
  position: PhysicalPosition<i32>,
  width: f64,
  monitor_position: PhysicalPosition<i32>,
  monitor_size: PhysicalSize<u32>,
  scale_factor: f64,
) -> bool {
  let overlap = |start: f64, length: f64, monitor_start: i32, monitor_length: u32| {
    let monitor_start = monitor_start as f64;
    (start + length).min(monitor_start + monitor_length as f64) - start.max(monitor_start)
  };

  let visible_width = overlap(
    position.x as f64,
    width,
    monitor_position.x,
    monitor_size.width,
  );
  let visible_height = overlap(
    position.y as f64,
    40. * scale_factor,
    monitor_position.y,
    monitor_size.height,
  );

  visible_width >= 100. * scale_factor && visible_height >= 20. * scale_factor
}

pub fn debug_output<F: FnOnce()>(f: F) {
  if cfg!(debug_assertions) {
    f();
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  fn is_reachable(x: i32, y: i32, monitor: (i32, i32, u32, u32), scale_factor: f64) -> bool {
    is_title_bar_reachable(
      PhysicalPosition::new(x, y),
      1100. * scale_factor,
      PhysicalPosition::new(monitor.0, monitor.1),
      PhysicalSize::new(monitor.2, monitor.3),
      scale_factor,
    )
  }

  #[test]
  fn restores_positions_on_a_monitor() {
    let monitor = (0, 0, 1920, 1080);
    assert!(is_reachable(400, 200, monitor, 1.));
    // Partly outside, which people do on purpose
    assert!(is_reachable(-900, 200, monitor, 1.));
    assert!(is_reachable(1800, 1000, monitor, 1.));
    assert!(is_reachable(-8, -8, monitor, 1.));
    assert!(is_reachable(-1500, -300, (-2560, -360, 2560, 1440), 1.));
  }

  #[test]
  fn does_not_restore_positions_that_cannot_be_reached() {
    let monitor = (0, 0, 1920, 1080);
    // Minimized
    assert!(!is_reachable(-32000, -32000, monitor, 1.));
    // On a monitor that is gone
    assert!(!is_reachable(2500, 200, monitor, 1.));
    // Only the bottom or a thin strip is visible
    assert!(!is_reachable(400, -500, monitor, 1.));
    assert!(!is_reachable(1900, 200, monitor, 1.));
    assert!(!is_reachable(400, 1070, monitor, 1.));
    // A thin strip at 200%, but wide enough at 100%
    assert!(!is_reachable(1780, 200, monitor, 2.));
  }

  #[test]
  fn does_not_use_the_size_of_a_minimized_window() {
    let state = |width, height| WindowState {
      width,
      height,
      ..Default::default()
    };
    assert!(state(157., 25.).usable_size().is_none());
    assert!(state(0., 0.).usable_size().is_none());
    assert!(state(310., 420.).usable_size().is_some());
  }

  #[test]
  fn reads_states_of_earlier_versions() {
    // Written by 0.7.0: one window, 1571x797 at 486, 287
    let mut bytes: Vec<u8> = vec![1, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0];
    bytes.extend(b"main");
    bytes.extend(1571f64.to_le_bytes());
    bytes.extend(797f64.to_le_bytes());
    for number in [486i32, 287, 487, 287] {
      bytes.extend(number.to_le_bytes());
    }
    bytes.extend([0, 1, 0]);

    let states: HashMap<String, WindowState> = bincode::deserialize(&bytes).unwrap();
    assert_eq!(states["main"].usable_size(), Some(LogicalSize::new(1571., 797.)));
    assert_eq!((states["main"].x, states["main"].y), (486, 287));
    assert_eq!(bincode::serialize(&states).unwrap(), bytes);
  }
}
