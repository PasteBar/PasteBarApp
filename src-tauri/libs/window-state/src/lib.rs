// Copyright 2021 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT

use bitflags::bitflags;
use serde::{Deserialize, Serialize};
use tauri::{
  plugin::{Builder as PluginBuilder, TauriPlugin},
  LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, RunEvent, Runtime,
  WebviewWindow, Window, WindowEvent,
};

use std::{
  collections::{HashMap, HashSet},
  fs::{create_dir_all, read, rename, write},
  path::{Path, PathBuf},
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
  dir: Option<PathBuf>,
}

impl WindowStateCache {
  // Never ask a window anything while the states are locked. It answers on the main thread,
  // which may be waiting for the states.
  fn get(&self, label: &str) -> Option<WindowState> {
    self.states.lock().unwrap().get(label).cloned()
  }

  fn update(&self, label: &str, change: impl FnOnce(&mut WindowState)) {
    let mut states = self.states.lock().unwrap();
    change(states.entry(label.into()).or_default());
  }

  fn switch(&self, label: &str, from: &str, to: &str) -> Option<WindowState> {
    let mut states = self.states.lock().unwrap();
    if let Some(current) = states.get(label).cloned() {
      states.insert(from.into(), current);
    }
    let next = states
      .get(to)
      .filter(|state| state.usable_size().is_some())
      .cloned()?;
    states.insert(label.into(), next.clone());
    Some(next)
  }

  fn write_to_disk<R: Runtime>(&self, app: &tauri::AppHandle<R>) -> Result<()> {
    if let Some(app_dir) = state_dir(app, self.dir.as_deref()) {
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

/// Of the app, if no other one is given
fn state_dir<R: Runtime>(app: &tauri::AppHandle<R>, dir: Option<&Path>) -> Option<PathBuf> {
  dir
    .map(Path::to_path_buf)
    .or_else(|| app.path().app_config_dir().ok())
}

pub trait AppHandleExt {
  /// Saves all open windows state to disk. Without flags, writes what is already remembered.
  fn save_window_state(&self, flags: StateFlags) -> Result<()>;
  /// The saved inner size, also when the window does not exist yet
  fn saved_window_size(&self, label: &str) -> Option<LogicalSize<f64>>;
  /// Changes the saved inner size of a window that this plugin does not track. It is written
  /// to disk with the next save.
  fn set_saved_window_size(&self, label: &str, size: LogicalSize<f64>);
}

impl<R: Runtime> AppHandleExt for tauri::AppHandle<R> {
  fn save_window_state(&self, flags: StateFlags) -> Result<()> {
    let cache = self.state::<WindowStateCache>();
    let labels: Vec<String> = cache.states.lock().unwrap().keys().cloned().collect();

    for label in labels {
      if let Some(window) = self.get_webview_window(&label) {
        window.remember_state(flags);
      }
    }

    cache.write_to_disk(self)
  }

  fn saved_window_size(&self, label: &str) -> Option<LogicalSize<f64>> {
    let cache = self.state::<WindowStateCache>();
    cache.get(label).and_then(|state| state.usable_size())
  }

  fn set_saved_window_size(&self, label: &str, size: LogicalSize<f64>) {
    self.state::<WindowStateCache>().update(label, |state| {
      state.width = size.width;
      state.height = size.height;
    });
  }
}

pub trait WindowExt {
  /// Restores this window state from disk
  fn restore_state(&self, flags: StateFlags) -> tauri::Result<()>;
  /// Remembers the state as it is now. It is written to disk with the next save.
  fn remember_state(&self, flags: StateFlags);
  /// For a window with two layouts: saves its size and position under one name, and restores
  /// the other one. Stays as it is when the other one was never saved.
  fn switch_state(&self, from: &str, to: &str) -> Result<()>;
}

impl<R: Runtime> WindowExt for Window<R> {
  fn remember_state(&self, flags: StateFlags) {
    let cache = self.state::<WindowStateCache>();
    if flags.is_empty() || cache.denylist.contains(self.label()) {
      return;
    }
    // Fails when the window is being closed
    if let Ok(observation) = self.observe(flags) {
      cache.update(self.label(), |state| observation.apply(state));
    }
  }

  fn switch_state(&self, from: &str, to: &str) -> Result<()> {
    let flags = StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED;
    self.remember_state(flags);

    let cache = self.state::<WindowStateCache>();
    let current = cache.get(self.label()).unwrap_or_default();
    let next = cache.switch(self.label(), from, to);

    if let Some(next) = next {
      if current.maximized && !next.maximized {
        self.unmaximize()?;
      }
      self.restore_state(flags)?;
    }

    cache.write_to_disk(self.app_handle())
  }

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

        // Only the position can have been saved
        let width = match state.usable_size() {
          Some(size) => size.width,
          None => {
            let size = self.inner_size()?;
            size.to_logical::<f64>(self.scale_factor()?).width
          }
        };

        let is_reachable = self
          .available_monitors()?
          .iter()
          .any(|monitor| MonitorArea::from(monitor).has_title_bar(position, width));

        if is_reachable {
          // Moving to a monitor with another scale factor resizes the window, which can move
          // it again. The second time it already has the right size.
          self.set_position(position)?;
          self.set_position(position)?;
        } else {
          // The monitor is gone, or the window was saved while it was minimized
          let size = state
            .usable_size()
            .filter(|_| flags.contains(StateFlags::SIZE));
          if let (Some(size), Some(monitor)) = (size, self.current_monitor()?) {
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
        #[cfg(target_os = "windows")]
        if let Ok(hwnd) = self.hwnd() {
          remember_normal_position(hwnd.0 as isize);
        }
        self.maximize()?;
      }

      if flags.contains(StateFlags::FULLSCREEN) {
        self.set_fullscreen(state.fullscreen)?;
      }
    } else {
      let observation = self.observe(flags)?;
      cache.update(self.label(), |state| observation.apply(state));
    }

    Ok(())
  }
}

impl<R: Runtime> WindowExt for WebviewWindow<R> {
  fn restore_state(&self, flags: StateFlags) -> tauri::Result<()> {
    self.as_ref().window().restore_state(flags)
  }

  fn remember_state(&self, flags: StateFlags) {
    self.as_ref().window().remember_state(flags)
  }

  fn switch_state(&self, from: &str, to: &str) -> Result<()> {
    self.as_ref().window().switch_state(from, to)
  }
}

/// tao marks a hidden window as maximized before it is. Then Windows does not store the position
/// to go back to, except when someone asks for it before.
#[cfg(target_os = "windows")]
fn remember_normal_position(hwnd: isize) {
  use winapi::um::winuser::{GetWindowPlacement, WINDOWPLACEMENT};

  unsafe {
    let mut placement: WINDOWPLACEMENT = std::mem::zeroed();
    placement.length = std::mem::size_of::<WINDOWPLACEMENT>() as u32;
    GetWindowPlacement(hwnd as _, &mut placement);
  }
}

/// What a window reported. Only these values change in the saved state, because another
/// thread can be saving the others at the same time.
#[derive(Default)]
struct Observation {
  maximized: Option<bool>,
  fullscreen: Option<bool>,
  visible: Option<bool>,
  size: Option<LogicalSize<f64>>,
  position: Option<PhysicalPosition<i32>>,
  /// The monitor of a maximized window
  maximized_on: Option<MonitorArea>,
}

impl Observation {
  fn apply(self, state: &mut WindowState) {
    if let Some(maximized) = self.maximized {
      state.maximized = maximized;
    }
    if let Some(fullscreen) = self.fullscreen {
      state.fullscreen = fullscreen;
    }
    if let Some(visible) = self.visible {
      state.visible = visible;
    }
    if let Some(size) = self.size {
      state.width = size.width;
      state.height = size.height;
    }

    let position = match self.maximized_on {
      // Maximized on another monitor than the one it was on before, so it has to open there
      Some(monitor)
        if !monitor
          .has_title_bar_center(PhysicalPosition::new(state.x, state.y), state.width) =>
      {
        Some(monitor.default_position())
      }
      _ => self.position,
    };
    if let Some(position) = position {
      state.x = position.x;
      state.y = position.y;
      state.prev_x = position.x;
      state.prev_y = position.y;
    }
  }
}

trait WindowExtInternal {
  fn observe(&self, flags: StateFlags) -> tauri::Result<Observation>;
}

impl<R: Runtime> WindowExtInternal for Window<R> {
  fn observe(&self, flags: StateFlags) -> tauri::Result<Observation> {
    let mut observation = Observation::default();

    // Windows moves a minimized window to -32000, -32000 and makes it tiny. Keep what was
    // saved before.
    if self.is_minimized()? {
      return Ok(observation);
    }

    let is_maximized = self.is_maximized()?;
    let is_fullscreen = self.is_fullscreen()?;

    if flags.contains(StateFlags::MAXIMIZED) {
      observation.maximized = Some(is_maximized);
    }

    if flags.contains(StateFlags::FULLSCREEN) {
      observation.fullscreen = Some(is_fullscreen);
    }

    if flags.contains(StateFlags::VISIBLE) {
      observation.visible = Some(self.is_visible()?);
    }

    // Keep the size and position to go back to
    if is_maximized || is_fullscreen {
      if flags.contains(StateFlags::POSITION) {
        observation.maximized_on = self.current_monitor()?.as_ref().map(MonitorArea::from);
      }
      return Ok(observation);
    }

    if flags.contains(StateFlags::SIZE) {
      // Not the scale factor of the monitor: a hidden window can be on none
      let size = self.inner_size()?.to_logical::<f64>(self.scale_factor()?);

      if size.width >= MIN_SAVED_SIZE.width && size.height >= MIN_SAVED_SIZE.height {
        observation.size = Some(size);
      }
    }

    if flags.contains(StateFlags::POSITION) {
      observation.position = Some(self.outer_position()?);
    }

    Ok(observation)
  }
}

#[derive(Default)]
pub struct Builder {
  dir: Option<PathBuf>,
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

  /// Saves the state in this folder, instead of the one of the app
  pub fn with_dir(mut self, dir: Option<&Path>) -> Self {
    self.dir = dir.map(Path::to_path_buf);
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
    let dir = self.dir.clone();
    PluginBuilder::new("window-state")
      .invoke_handler(tauri::generate_handler![
        cmd::save_window_state,
        cmd::restore_state
      ])
      .setup(move |app, _api| {
        let states: HashMap<String, WindowState> =
          if let Some(app_dir) = state_dir(app, dir.as_deref()) {
            let state_path = app_dir.join(STATE_FILENAME);
            if state_path.exists() {
              read(state_path)
                .map_err(Error::Io)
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
          dir,
        });
        Ok(())
      })
      .on_window_ready(move |window| {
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
            window_clone.remember_state(flags);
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

#[derive(Clone, Copy)]
struct MonitorArea {
  position: PhysicalPosition<i32>,
  size: PhysicalSize<u32>,
  scale_factor: f64,
}

impl From<&Monitor> for MonitorArea {
  fn from(monitor: &Monitor) -> Self {
    Self {
      position: *monitor.position(),
      size: *monitor.size(),
      scale_factor: monitor.scale_factor(),
    }
  }
}

impl MonitorArea {
  /// Whether enough of the top of the window is on the monitor to move the window with it.
  /// The width is in points.
  fn has_title_bar(&self, position: PhysicalPosition<i32>, width: f64) -> bool {
    let overlap = |start: i32, length: f64, monitor_start: i32, monitor_length: u32| {
      let (start, monitor_start) = (start as f64, monitor_start as f64);
      (start + length).min(monitor_start + monitor_length as f64) - start.max(monitor_start)
    };

    let visible_width = overlap(
      position.x,
      width * self.scale_factor,
      self.position.x,
      self.size.width,
    );
    let visible_height = overlap(
      position.y,
      40. * self.scale_factor,
      self.position.y,
      self.size.height,
    );

    visible_width >= 100. * self.scale_factor && visible_height >= 20. * self.scale_factor
  }

  /// Whether a window belongs to this monitor, and not only reaches into it.
  fn has_title_bar_center(&self, position: PhysicalPosition<i32>, width: f64) -> bool {
    let x = position.x as f64 + width * self.scale_factor / 2. - self.position.x as f64;
    let y = position.y as f64 + 20. * self.scale_factor - self.position.y as f64;

    (0. ..self.size.width as f64).contains(&x) && (0. ..self.size.height as f64).contains(&y)
  }

  fn default_position(&self) -> PhysicalPosition<i32> {
    let distance = (50. * self.scale_factor).round() as i32;
    PhysicalPosition::new(self.position.x + distance, self.position.y + distance)
  }
}

pub fn debug_output<F: FnOnce()>(f: F) {
  if cfg!(debug_assertions) {
    f();
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  fn monitor_area(area: (i32, i32, u32, u32), scale_factor: f64) -> MonitorArea {
    MonitorArea {
      position: PhysicalPosition::new(area.0, area.1),
      size: PhysicalSize::new(area.2, area.3),
      scale_factor,
    }
  }

  fn is_reachable(x: i32, y: i32, monitor: (i32, i32, u32, u32), scale_factor: f64) -> bool {
    monitor_area(monitor, scale_factor).has_title_bar(PhysicalPosition::new(x, y), 1100.)
  }

  #[test]
  fn opens_maximized_on_the_monitor_where_it_was_maximized() {
    let saved = WindowState {
      width: 1100.,
      height: 730.,
      x: 400,
      y: 200,
      prev_x: 400,
      prev_y: 200,
      ..Default::default()
    };
    let maximize_on = |monitor| {
      let mut state = saved.clone();
      Observation {
        maximized: Some(true),
        maximized_on: Some(monitor),
        ..Default::default()
      }
      .apply(&mut state);
      state
    };

    let same = maximize_on(monitor_area((0, 0, 1920, 1080), 1.));
    assert!(same.maximized);
    assert_eq!((same.x, same.y, same.width), (400, 200, 1100.));

    let other = maximize_on(monitor_area((1920, -200, 3840, 2160), 2.));
    assert_eq!((other.x, other.y, other.prev_x), (2020, -100, 2020));
    assert_eq!((other.width, other.height), (1100., 730.));
  }

  #[test]
  fn keeps_a_size_for_each_layout() {
    let state = |width| WindowState {
      width,
      height: 700.,
      ..Default::default()
    };
    let cache = WindowStateCache {
      states: Mutex::new(HashMap::from([("main".to_string(), state(1100.))])),
      denylist: HashSet::new(),
      dir: None,
    };

    // The first time, the window stays as it is
    assert_eq!(cache.switch("main", "joined", "split"), None);
    assert_eq!(cache.get("main"), Some(state(1100.)));

    cache.update("main", |current| *current = state(800.));
    assert_eq!(cache.switch("main", "split", "joined"), Some(state(1100.)));
    assert_eq!(cache.get("main"), Some(state(1100.)));
    assert_eq!(cache.switch("main", "joined", "split"), Some(state(800.)));
  }

  #[test]
  fn changes_only_what_was_observed() {
    let mut state = WindowState {
      width: 900.,
      height: 700.,
      x: 10,
      maximized: true,
      ..Default::default()
    };
    Observation::default().apply(&mut state);
    Observation {
      position: Some(PhysicalPosition::new(30, 40)),
      ..Default::default()
    }
    .apply(&mut state);
    assert!(state.maximized);
    assert_eq!((state.width, state.x, state.y), (900., 30, 40));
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
