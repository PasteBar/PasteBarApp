//! Places the Quick Paste window next to the mouse cursor.
//!
//! Windows reports the cursor, monitors and windows in physical pixels of one virtual
//! screen, so everything is calculated in physical pixels there. macOS uses points, which
//! are the same on every monitor. A monitor can be on any side of the main one, so
//! coordinates can be negative.

use mouse_position::mouse_position::Mouse;
use tauri::{Runtime, WebviewWindow};

/// Space between the cursor and the window, so that it does not cover what is being typed
const CURSOR_DISTANCE: f64 = 50.0;

/// Space between the window and the edge of the monitor
const EDGE_DISTANCE: f64 = 8.0;

/// Title bar and borders, at most
const WINDOW_FRAME: (f64, f64) = (16.0, 40.0);

#[derive(Clone, Copy, Debug, PartialEq)]
struct Area {
  x: f64,
  y: f64,
  width: f64,
  height: f64,
}

impl Area {
  /// Zero when the point is inside. The right and bottom edges belong to the next monitor.
  fn distance_to(&self, (x, y): (f64, f64)) -> f64 {
    let dx = (self.x - x).max(x - (self.x + self.width - 1.0)).max(0.0);
    let dy = (self.y - y).max(y - (self.y + self.height - 1.0)).max(0.0);
    dx.hypot(dy)
  }
}

/// The window opens to the right of the cursor, or to the left when there is no space, and
/// always completely inside the area.
fn position_near_cursor(
  (cursor_x, cursor_y): (f64, f64),
  area: Area,
  (width, height): (f64, f64),
  scale_factor: f64,
) -> (f64, f64) {
  let distance = CURSOR_DISTANCE * scale_factor;
  let edge = EDGE_DISTANCE * scale_factor;

  let right = area.x + area.width - edge;
  let x = if cursor_x + distance + width <= right {
    cursor_x + distance
  } else {
    cursor_x - distance - width
  };
  let y = cursor_y - distance;

  // The top left corner last, so that the title bar is visible on a very small monitor
  (
    x.min(right - width).max(area.x + edge),
    y.min(area.y + area.height - edge - height)
      .max(area.y + edge),
  )
}

/// Index of the area with the cursor, or of the nearest one
fn find_area(cursor: (f64, f64), areas: &[Area]) -> Option<usize> {
  (0..areas.len()).min_by(|a, b| {
    areas[*a]
      .distance_to(cursor)
      .total_cmp(&areas[*b].distance_to(cursor))
  })
}

/// The place where the window will open
pub struct Target {
  cursor: (f64, f64),
  /// The monitor with the cursor, without the taskbar, or the menu bar and the Dock
  area: Area,
  /// Pixels per point, or 1 when the area is in points
  scale_factor: f64,
}

impl Target {
  /// Makes a window that was resized on a large monitor fit on this one. Takes and returns
  /// the inner size in points.
  pub fn limit_size(&self, (width, height): (f64, f64)) -> (f64, f64) {
    (
      width.min(self.area.width / self.scale_factor - 2.0 * EDGE_DISTANCE - WINDOW_FRAME.0),
      height.min(self.area.height / self.scale_factor - 2.0 * EDGE_DISTANCE - WINDOW_FRAME.1),
    )
  }

  #[cfg(target_os = "windows")]
  pub fn find<R: Runtime>(window: &WebviewWindow<R>) -> Result<Self, String> {
    let (x, y) = get_cursor()?;
    let cursor = (x as f64, y as f64);

    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let areas: Vec<Area> = monitors
      .iter()
      .map(|monitor| Area {
        x: monitor.position().x as f64,
        y: monitor.position().y as f64,
        width: monitor.size().width as f64,
        height: monitor.size().height as f64,
      })
      .collect();
    let index = find_area(cursor, &areas).ok_or("No monitor found")?;

    Ok(Self {
      cursor,
      area: get_work_area((x, y)).unwrap_or(areas[index]),
      scale_factor: monitors[index].scale_factor(),
    })
  }

  #[cfg(target_os = "macos")]
  pub fn find<R: Runtime>(window: &WebviewWindow<R>) -> Result<Self, String> {
    let (x, y) = get_cursor()?;
    let cursor = (x as f64, y as f64);

    // NSScreen can only be used on the main thread
    let (tx, rx) = std::sync::mpsc::channel();
    window
      .run_on_main_thread(move || {
        let _ = tx.send(get_screens());
      })
      .map_err(|e| e.to_string())?;
    let (areas, visible_areas): (Vec<Area>, Vec<Area>) =
      rx.recv().map_err(|e| e.to_string())?.into_iter().unzip();
    let index = find_area(cursor, &areas).ok_or("No monitor found")?;

    Ok(Self {
      cursor,
      area: visible_areas[index],
      scale_factor: 1.0,
    })
  }

  #[cfg(target_os = "windows")]
  pub fn move_window<R: Runtime>(&self, window: &WebviewWindow<R>) -> Result<(), String> {
    let get_size = || {
      window
        .outer_size()
        .map(|size| (size.width as f64, size.height as f64))
        .map_err(|e| e.to_string())
    };
    let move_to = |(x, y): (f64, f64)| {
      window
        .set_position(tauri::PhysicalPosition::new(x.round() as i32, y.round() as i32))
        .map_err(|e| e.to_string())
    };

    // First to the center of the monitor. The window is still hidden and can have the size
    // for another scale factor. There it is mostly on this monitor, so Windows resizes it.
    let (width, height) = get_size()?;
    move_to((
      self.area.x + (self.area.width - width) / 2.0,
      self.area.y + (self.area.height - height) / 2.0,
    ))?;

    move_to(position_near_cursor(
      self.cursor,
      self.area,
      get_size()?,
      self.scale_factor,
    ))
  }

  #[cfg(target_os = "macos")]
  pub fn move_window<R: Runtime>(&self, window: &WebviewWindow<R>) -> Result<(), String> {
    let size = window
      .outer_size()
      .map_err(|e| e.to_string())?
      .to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    let (x, y) = position_near_cursor(
      self.cursor,
      self.area,
      (size.width, size.height),
      self.scale_factor,
    );
    window
      .set_position(tauri::LogicalPosition::new(x, y))
      .map_err(|e| e.to_string())
  }
}

fn get_cursor() -> Result<(i32, i32), String> {
  match Mouse::get_mouse_position() {
    Mouse::Position { x, y } => Ok((x, y)),
    Mouse::Error => Err("Failed to get the mouse position".to_string()),
  }
}

/// The complete and the visible area of each screen
#[cfg(target_os = "macos")]
fn get_screens() -> Vec<(Area, Area)> {
  use cocoa::appkit::NSScreen;
  use cocoa::base::nil;
  use cocoa::foundation::{NSArray, NSRect};

  let to_area = |rect: NSRect| Area {
    x: rect.origin.x,
    y: rect.origin.y,
    width: rect.size.width,
    height: rect.size.height,
  };

  unsafe {
    let screens = NSScreen::screens(nil);
    let frames: Vec<(Area, Area)> = (0..NSArray::count(screens))
      .map(|index| {
        let screen = NSArray::objectAtIndex(screens, index);
        (
          to_area(NSScreen::frame(screen)),
          to_area(NSScreen::visibleFrame(screen)),
        )
      })
      .collect();

    // The first screen is the one with the origin
    let main_height = frames.first().map_or(0.0, |(frame, _)| frame.height);
    frames
      .into_iter()
      .map(|(frame, visible_frame)| {
        (
          from_bottom_left(frame, main_height),
          from_bottom_left(visible_frame, main_height),
        )
      })
      .collect()
  }
}

/// NSScreen counts up from the bottom of the main screen. The cursor and window positions
/// count down from its top.
#[cfg(any(target_os = "macos", test))]
fn from_bottom_left(area: Area, main_height: f64) -> Area {
  Area {
    y: main_height - area.y - area.height,
    ..area
  }
}

/// The monitor without the taskbar
#[cfg(target_os = "windows")]
fn get_work_area((x, y): (i32, i32)) -> Option<Area> {
  use winapi::shared::windef::POINT;
  use winapi::um::winuser::{
    GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
  };

  let mut info: MONITORINFO = unsafe { std::mem::zeroed() };
  info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;

  let is_found = unsafe {
    let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
    GetMonitorInfoW(monitor, &mut info) != 0
  };

  is_found.then(|| Area {
    x: info.rcWork.left as f64,
    y: info.rcWork.top as f64,
    width: (info.rcWork.right - info.rcWork.left) as f64,
    height: (info.rcWork.bottom - info.rcWork.top) as f64,
  })
}

#[cfg(test)]
mod tests {
  use super::*;

  const WINDOW: (f64, f64) = (310.0, 450.0);

  fn area(x: f64, y: f64, width: f64, height: f64) -> Area {
    Area {
      x,
      y,
      width,
      height,
    }
  }

  fn place(cursor: (f64, f64), areas: &[Area]) -> (f64, f64) {
    let area = areas[find_area(cursor, areas).unwrap()];
    position_near_cursor(cursor, area, WINDOW, 1.0)
  }

  #[test]
  fn opens_to_the_right_of_the_cursor() {
    let monitors = [area(0.0, 0.0, 1920.0, 1040.0)];
    assert_eq!(place((500.0, 400.0), &monitors), (550.0, 350.0));
  }

  #[test]
  fn opens_to_the_left_without_space_on_the_right() {
    let monitors = [area(0.0, 0.0, 1920.0, 1040.0)];
    assert_eq!(place((1800.0, 400.0), &monitors), (1440.0, 350.0));
  }

  #[test]
  fn does_not_continue_on_the_next_monitor() {
    let monitors = [
      area(0.0, 0.0, 1920.0, 1040.0),
      area(1920.0, 0.0, 1920.0, 1040.0),
    ];
    assert_eq!(place((1800.0, 400.0), &monitors), (1440.0, 350.0));
    assert_eq!(place((1930.0, 400.0), &monitors), (1980.0, 350.0));
  }

  #[test]
  fn works_on_monitors_to_the_left_and_above() {
    let monitors = [
      area(0.0, 0.0, 1920.0, 1040.0),
      area(-2560.0, -200.0, 2560.0, 1440.0),
      area(0.0, -1080.0, 1920.0, 1080.0),
    ];
    assert_eq!(place((-2000.0, 300.0), &monitors), (-1950.0, 250.0));
    assert_eq!(place((-100.0, 300.0), &monitors), (-460.0, 250.0));
    assert_eq!(place((500.0, -700.0), &monitors), (550.0, -750.0));
  }

  #[test]
  fn uses_the_height_of_its_own_monitor() {
    let monitors = [
      area(0.0, 0.0, 1366.0, 728.0),
      area(1366.0, 0.0, 2560.0, 1400.0),
    ];
    // The other monitor is higher, but there is no more space on this one
    assert_eq!(place((300.0, 700.0), &monitors), (350.0, 728.0 - 8.0 - 450.0));
  }

  #[test]
  fn scales_distances_and_stays_inside() {
    let monitor = area(3840.0, 0.0, 3840.0, 2080.0);
    let window = (WINDOW.0 * 2.0, WINDOW.1 * 2.0);
    assert_eq!(
      position_near_cursor((4000.0, 1000.0), monitor, window, 2.0),
      (4100.0, 900.0)
    );
    assert_eq!(
      position_near_cursor((7600.0, 2000.0), monitor, window, 2.0),
      (7600.0 - 100.0 - 620.0, 2080.0 - 16.0 - 900.0)
    );
  }

  #[test]
  fn is_always_completely_visible() {
    let monitors = [
      area(0.0, 0.0, 1920.0, 1040.0),
      area(-1280.0, 300.0, 1280.0, 984.0),
      area(1920.0, -500.0, 1080.0, 1880.0),
      area(200.0, 1080.0, 1366.0, 728.0),
    ];
    for monitor in monitors {
      for step_x in 0..=40 {
        for step_y in 0..=40 {
          let cursor = (
            monitor.x + (monitor.width - 1.0) * step_x as f64 / 40.0,
            monitor.y + (monitor.height - 1.0) * step_y as f64 / 40.0,
          );
          let (x, y) = place(cursor, &monitors);
          assert!(
            x >= monitor.x
              && y >= monitor.y
              && x + WINDOW.0 <= monitor.x + monitor.width
              && y + WINDOW.1 <= monitor.y + monitor.height,
            "{cursor:?} on {monitor:?} gives {x}, {y}"
          );
        }
      }
    }
  }

  #[test]
  fn first_pixel_of_the_next_monitor_is_not_on_this_one() {
    let monitors = [
      area(0.0, 0.0, 1920.0, 1080.0),
      area(1920.0, 0.0, 1920.0, 1080.0),
    ];
    assert_eq!(find_area((1919.0, 10.0), &monitors), Some(0));
    assert_eq!(find_area((1920.0, 10.0), &monitors), Some(1));
  }

  #[test]
  fn uses_the_nearest_monitor_for_a_point_between_them() {
    let monitors = [
      area(0.0, 0.0, 1920.0, 1080.0),
      area(1920.0, 500.0, 1280.0, 720.0),
    ];
    assert_eq!(find_area((1950.0, 490.0), &monitors), Some(1));
    assert_eq!(find_area((1950.0, 490.0), &[]), None);
  }

  #[test]
  fn makes_a_large_window_fit() {
    let target = |width, height, scale_factor| Target {
      cursor: (0.0, 0.0),
      area: area(0.0, 0.0, width, height),
      scale_factor,
    };
    assert_eq!(
      target(1920.0, 1040.0, 1.0).limit_size((500.0, 800.0)),
      (500.0, 800.0)
    );
    let (width, height) = target(1280.0, 720.0, 1.0).limit_size((500.0, 800.0));
    assert_eq!((width, height), (500.0, 664.0));
    // The same monitor area, but with larger points
    assert_eq!(
      target(2560.0, 1440.0, 2.0).limit_size((500.0, 800.0)),
      (500.0, 664.0)
    );
    let size = (width + WINDOW_FRAME.0, height + WINDOW_FRAME.1);
    let (_, y) = position_near_cursor((600.0, 700.0), area(0.0, 0.0, 1280.0, 720.0), size, 1.0);
    assert_eq!((y, y + size.1), (8.0, 712.0));
  }

  #[test]
  fn converts_macos_screens() {
    // The main screen, its area without the menu bar and the Dock, and screens above,
    // below and to the right, aligned at the bottom
    let convert = |y, height| from_bottom_left(area(0.0, y, 100.0, height), 900.0).y;
    assert_eq!(convert(0.0, 900.0), 0.0);
    assert_eq!(convert(70.0, 792.0), 38.0);
    assert_eq!(convert(900.0, 1080.0), -1080.0);
    assert_eq!(convert(-1080.0, 1080.0), 900.0);
    assert_eq!(convert(0.0, 1440.0), -540.0);
  }

  #[test]
  fn shows_the_title_bar_on_a_monitor_that_is_too_small() {
    let monitors = [area(0.0, 0.0, 300.0, 400.0)];
    assert_eq!(place((200.0, 300.0), &monitors), (8.0, 8.0));
  }
}
