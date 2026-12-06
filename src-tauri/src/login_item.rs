//! Start at login in the Mac App Store build. The sandbox does not allow the LaunchAgent of the other
//! builds, so it asks macOS through SMAppService (macOS 13 and later). Without it, start at login is off.

use objc::runtime::{Class, Object, BOOL, YES};
use objc::{msg_send, sel, sel_impl};

#[link(name = "ServiceManagement", kind = "framework")]
extern "C" {}

/// `SMAppServiceStatusEnabled`
const ENABLED: isize = 1;

fn main_app_service() -> Option<*mut Object> {
  let class = Class::get("SMAppService")?;
  let service: *mut Object = unsafe { msg_send![class, mainAppService] };
  (!service.is_null()).then_some(service)
}

pub fn is_enabled() -> bool {
  main_app_service().is_some_and(|service| {
    let status: isize = unsafe { msg_send![service, status] };
    status == ENABLED
  })
}

pub fn set_enabled(enabled: bool) -> Result<(), String> {
  let service = main_app_service().ok_or("Start at login needs macOS 13 or later")?;
  let mut error: *mut Object = std::ptr::null_mut();
  let done: BOOL = unsafe {
    if enabled {
      msg_send![service, registerAndReturnError: &mut error]
    } else {
      msg_send![service, unregisterAndReturnError: &mut error]
    }
  };
  if done == YES {
    Ok(())
  } else {
    Err(describe(error))
  }
}

fn describe(error: *mut Object) -> String {
  if error.is_null() {
    return "Start at login could not be changed".to_string();
  }
  unsafe {
    let text: *mut Object = msg_send![error, localizedDescription];
    let utf8: *const std::os::raw::c_char = msg_send![text, UTF8String];
    if utf8.is_null() {
      return "Start at login could not be changed".to_string();
    }
    std::ffi::CStr::from_ptr(utf8).to_string_lossy().into_owned()
  }
}
