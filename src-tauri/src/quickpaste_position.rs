//! Places the Quick Paste window next to the mouse cursor.
//!
//! Windows reports the cursor, monitors and windows in physical pixels of one virtual
//! screen, so everything is calculated in physical pixels there. macOS uses points, which
//! are the same on every monitor. A monitor can be on any side of the main one, so
//! coordinates can be negative.

use mouse_position::mouse_position::Mouse;
use tauri::{Runtime, Window};

/// Space between the cursor and the window, so that it does not cover what is being typed
const CURSOR_DISTANCE: f64 = 50.0;

/// Space between the window and the edge of the monitor
const EDGE_DISTANCE: f64 = 8.0;

/// Tauri does not report the area without the menu bar. This is its height on a MacBook
/// with a notch, where it is the highest.
#[cfg(target_os = "macos")]
const MENU_BAR_HEIGHT: f64 = 38.0;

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

#[cfg(target_os = "windows")]
pub fn move_near_cursor<R: Runtime>(window: &Window<R>) -> Result<(), String> {
  let cursor = match Mouse::get_mouse_position() {
    Mouse::Position { x, y } => (x, y),
    Mouse::Error => return Err("Failed to get the mouse position".to_string()),
  };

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

  let cursor_position = (cursor.0 as f64, cursor.1 as f64);
  let index = find_area(cursor_position, &areas).ok_or("No monitor found")?;
  let scale_factor = monitors[index].scale_factor();
  let area = get_work_area(cursor).unwrap_or(areas[index]);

  // The window still has the scale factor of the monitor it was created on
  let size = window
    .outer_size()
    .map_err(|e| e.to_string())?
    .to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
  let size = (size.width * scale_factor, size.height * scale_factor);

  let (x, y) = position_near_cursor(cursor_position, area, size, scale_factor);
  let position = tauri::PhysicalPosition::new(x.round() as i32, y.round() as i32);

  // Moving to a monitor with another scale factor resizes the window, which can move it
  // again. The second time it already has the right size.
  window.set_position(position).map_err(|e| e.to_string())?;
  window.set_position(position).map_err(|e| e.to_string())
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

#[cfg(not(target_os = "windows"))]
pub fn move_near_cursor<R: Runtime>(window: &Window<R>) -> Result<(), String> {
  let cursor = match Mouse::get_mouse_position() {
    Mouse::Position { x, y } => (x as f64, y as f64),
    Mouse::Error => return Err("Failed to get the mouse position".to_string()),
  };

  let areas: Vec<Area> = window
    .available_monitors()
    .map_err(|e| e.to_string())?
    .iter()
    .map(|monitor| {
      // Tauri multiplies the points of each monitor by its own scale factor
      let position = monitor.position().to_logical::<f64>(monitor.scale_factor());
      let size = monitor.size().to_logical::<f64>(monitor.scale_factor());
      Area {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
      }
    })
    .collect();

  let index = find_area(cursor, &areas).ok_or("No monitor found")?;

  #[allow(unused_mut)]
  let mut area = areas[index];
  #[cfg(target_os = "macos")]
  {
    area.y += MENU_BAR_HEIGHT;
    area.height -= MENU_BAR_HEIGHT;
  }

  let size = window
    .outer_size()
    .map_err(|e| e.to_string())?
    .to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);

  let (x, y) = position_near_cursor(cursor, area, (size.width, size.height), 1.0);
  window
    .set_position(tauri::LogicalPosition::new(x, y))
    .map_err(|e| e.to_string())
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
  fn shows_the_title_bar_on_a_monitor_that_is_too_small() {
    let monitors = [area(0.0, 0.0, 300.0, 400.0)];
    assert_eq!(place((200.0, 300.0), &monitors), (8.0, 8.0));
  }
}
