//! Keys on Wayland, with the RemoteDesktop portal.
//!
//! PasteBar has no access to the clipboard, the screen or the mouse this way: it asks for the keyboard
//! only. The desktop shows a sign in its top bar while a session is open, so it is closed soon after.

use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::pin::pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender};
use std::sync::OnceLock;
use std::thread;
use std::time::Duration;

use ashpd::desktop::remote_desktop::{DeviceType, KeyState, RemoteDesktop};
use ashpd::desktop::{PersistMode, ResponseError, Session};
use ashpd::{AppID, WindowIdentifier};
use tokio::sync::{mpsc, oneshot};
use tokio::time::{sleep, timeout, Instant};

use crate::keys::Key;
use crate::{x11, Access, Error, CONFIG};

const HOLD_TIME: Duration = Duration::from_millis(20);

/// A form pastes several times. Longer than its waits, so that the session is opened once.
const CLOSE_AFTER: Duration = Duration::from_secs(3);

/// The desktop normally answers a valid token in less than half a second. After this time it showed its
/// dialog, or it is very busy, and the user can be in another window already.
const TOO_LATE: Duration = Duration::from_secs(5);

/// After this time without an answer, a paste most likely opened the dialog, and nobody has to wait for it.
const QUESTION_AFTER: Duration = Duration::from_secs(1);

/// For the question whether the desktop has the portal
const ANSWER_TIME: Duration = Duration::from_secs(5);

enum Task {
  Register(oneshot::Sender<()>),
  Access(SyncSender<Access>),
  Ask(Option<u32>, SyncSender<Access>),
  /// The time is when the key was asked for
  Press(Vec<Key>, Instant, SyncSender<Result<(), Error>>),
}

struct Open {
  portal: RemoteDesktop<'static>,
  session: Session<'static, RemoteDesktop<'static>>,
}

/// All keys go through one thread, one after the other. The callers can be in another runtime, which
/// could not start a second one.
fn tasks() -> &'static mpsc::UnboundedSender<Task> {
  static TASKS: OnceLock<mpsc::UnboundedSender<Task>> = OnceLock::new();
  TASKS.get_or_init(|| {
    let (sender, receiver) = mpsc::unbounded_channel();
    thread::spawn(move || {
      tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map(|runtime| runtime.block_on(work(receiver)))
    });
    sender
  })
}

fn run<T>(task: impl FnOnce(SyncSender<T>) -> Task) -> Option<T> {
  let (sender, receiver) = sync_channel(1);
  tasks().send(task(sender)).ok()?;
  receiver.recv().ok()
}

/// The dialog of the desktop is open. The thread waits for it, but nobody else has to.
static IS_ASKING: AtomicBool = AtomicBool::new(false);

pub fn access() -> Access {
  if IS_ASKING.load(Ordering::SeqCst) {
    return Access::NotAsked;
  }
  let (sender, receiver) = sync_channel(1);
  if tasks().send(Task::Access(sender)).is_err() {
    return Access::Unavailable;
  }
  loop {
    match receiver.recv_timeout(Duration::from_millis(50)) {
      Ok(access) => return access,
      // A paste before it opened the dialog
      Err(RecvTimeoutError::Timeout) if IS_ASKING.load(Ordering::SeqCst) => {
        return Access::NotAsked
      }
      Err(RecvTimeoutError::Timeout) => {}
      Err(RecvTimeoutError::Disconnected) => return Access::Unavailable,
    }
  }
}

pub fn ask(parent: Option<u32>) -> Access {
  if IS_ASKING.swap(true, Ordering::SeqCst) {
    return Access::NotAsked;
  }
  let access = run(|sender| Task::Ask(parent, sender)).unwrap_or(Access::Unavailable);
  IS_ASKING.store(false, Ordering::SeqCst);
  access
}

pub fn press(keys: &[Key]) -> Result<(), Error> {
  if IS_ASKING.load(Ordering::SeqCst) {
    return Err(Error::NotAllowed);
  }
  let keys = keys.to_vec();
  let asked_at = Instant::now();
  run(|sender| Task::Press(keys, asked_at, sender)).unwrap_or(Err(Error::Failed))
}

/// Waits until the desktop knows which app this is. Whoever uses other portals calls it first: it is the
/// first thing that a program can ask them, and it can ask it only once.
///
/// It also starts the connection to the desktop, which the whole program shares, in the thread here. In the
/// runtime of the app, a task that blocks could hold up the answers for all.
pub async fn register_app() {
  let (sender, receiver) = oneshot::channel();
  if tasks().send(Task::Register(sender)).is_ok() {
    let _ = receiver.await;
  }
}

/// For the dialogs of the desktop, and for the permissions that it keeps. Older portals do not have it, and
/// find the app another way.
async fn register() {
  let Some(config) = CONFIG.get() else { return };
  let result = match AppID::try_from(config.app_id.as_str()) {
    Ok(app_id) => ashpd::register_host_app(app_id).await,
    Err(e) => Err(e),
  };
  if let Err(e) = result {
    eprintln!("The desktop does not take the name of the app: {}", e);
  }
}

async fn work(mut tasks: mpsc::UnboundedReceiver<Task>) {
  let mut open: Option<Open> = None;
  let mut stopped_at: Option<Instant> = None;

  if timeout(ANSWER_TIME, register()).await.is_err() {
    eprintln!("The desktop did not answer the name of the app");
  }

  loop {
    let task = if open.is_some() {
      match timeout(CLOSE_AFTER, tasks.recv()).await {
        Ok(task) => task,
        Err(_) => {
          close(open.take()).await;
          continue;
        }
      }
    } else {
      tasks.recv().await
    };

    match task {
      None => break,
      Some(Task::Register(done)) => {
        let _ = done.send(());
      }
      Some(Task::Access(answer)) => {
        let _ = answer.send(get_access().await);
      }
      Some(Task::Ask(parent, answer)) => {
        let result = match get_access().await {
          Access::NotAsked => match start(parent).await {
            Ok(session) => {
              close(Some(session)).await;
              Access::Allowed
            }
            Err(_) => Access::NotAsked,
          },
          access => access,
        };
        let _ = answer.send(result);
      }
      Some(Task::Press(keys, asked_at, answer)) => {
        // It waited behind a question of the desktop: the user can be in another window now
        let result = if asked_at.elapsed() > TOO_LATE || is_stopped(stopped_at) {
          Err(Error::JustAllowed)
        } else {
          press_keys(&mut open, &keys).await
        };
        if result == Err(Error::JustAllowed) {
          close(open.take()).await;
          stopped_at = Some(Instant::now());
        }
        let _ = answer.send(result);
      }
    }
  }
  close(open).await;
}

/// The rest of a form comes right after a paste that was too late, and must not be pressed either.
fn is_stopped(stopped_at: Option<Instant>) -> bool {
  stopped_at.is_some_and(|at| at.elapsed() < CLOSE_AFTER)
}

async fn get_access() -> Access {
  let has_keyboard = timeout(ANSWER_TIME, async {
    let portal = RemoteDesktop::new().await?;
    portal.available_device_types().await
  });
  match has_keyboard.await {
    Ok(Ok(types)) if types.contains(DeviceType::Keyboard) => {
      if read_token().is_some() {
        Access::Allowed
      } else {
        Access::NotAsked
      }
    }
    _ => Access::Unavailable,
  }
}

async fn press_keys(open: &mut Option<Open>, keys: &[Key]) -> Result<(), Error> {
  if let Some(current) = open.as_ref() {
    if send(current, keys).await.is_ok() {
      return Ok(());
    }
    // The user can end the session in the top bar
    close(open.take()).await;
  }

  if read_token().is_none() {
    return Err(Error::NotAllowed);
  }
  let started_at = Instant::now();
  let mut starting = pin!(start(None));
  let started = match timeout(QUESTION_AFTER, &mut starting).await {
    Ok(started) => started,
    Err(_) => {
      let was_asking = IS_ASKING.swap(true, Ordering::SeqCst);
      let started = starting.await;
      IS_ASKING.store(was_asking, Ordering::SeqCst);
      started
    }
  };
  let session = open.insert(started?);
  if started_at.elapsed() > TOO_LATE {
    return Err(Error::JustAllowed);
  }
  send(session, keys).await.map_err(|e| {
    eprintln!("Failed to press a key with the portal: {}", e);
    Error::Failed
  })
}

/// Opens a session. The desktop asks the user, unless the token is still valid.
async fn start(parent: Option<u32>) -> Result<Open, Error> {
  let parent = parent.map(|window| WindowIdentifier::from_xid(window.into()));
  let result = async {
    let portal = RemoteDesktop::new().await?;
    let session = portal.create_session().await?;
    let token = read_token();
    portal
      .select_devices(
        &session,
        DeviceType::Keyboard.into(),
        token.as_deref(),
        PersistMode::ExplicitlyRevoked,
      )
      .await?
      .response()?;
    let selected = portal.start(&session, parent.as_ref()).await?.response()?;
    ashpd::Result::Ok((portal, session, selected))
  };

  let (portal, session, selected) = result.await.map_err(|e| {
    if matches!(e, ashpd::Error::Response(ResponseError::Cancelled)) {
      write_token(None);
      return Error::NotAllowed;
    }
    eprintln!("Failed to open the portal session: {}", e);
    Error::Failed
  })?;

  let open = Open { portal, session };
  if !selected.devices().contains(DeviceType::Keyboard) {
    write_token(None);
    close(Some(open)).await;
    return Err(Error::NotAllowed);
  }
  // Each token works once, and the answer has the next one
  write_token(selected.restore_token());
  Ok(open)
}

async fn send(open: &Open, keys: &[Key]) -> ashpd::Result<()> {
  // GNOME does not find V when the first layout has no Latin letters, such as Russian. Its place works.
  let by_place = keys.iter().any(x11::first_layout_lacks);
  let notify = |key: Key, state| async move {
    let (portal, session) = (&open.portal, &open.session);
    if by_place {
      portal
        .notify_keyboard_keycode(session, key.code.into(), state)
        .await
    } else {
      portal
        .notify_keyboard_keysym(session, key.keysym as i32, state)
        .await
    }
  };
  let mut result = Ok(());
  let mut down = 0;
  for key in keys {
    result = notify(*key, KeyState::Pressed).await;
    if result.is_err() {
      break;
    }
    down += 1;
  }
  sleep(HOLD_TIME).await;
  // Also after an error, so that no key stays down
  for key in keys[..down].iter().rev() {
    result = notify(*key, KeyState::Released).await.and(result);
  }
  result
}

async fn close(open: Option<Open>) {
  if let Some(open) = open {
    if let Err(e) = open.session.close().await {
      eprintln!("Failed to close the portal session: {}", e);
    }
  }
}

fn read_token() -> Option<String> {
  let token = fs::read_to_string(&CONFIG.get()?.token_file).ok()?;
  let token = token.trim();
  (!token.is_empty()).then(|| token.to_string())
}

/// Only the user can read it: it allows pressing keys.
fn write_token(token: Option<&str>) {
  let Some(config) = CONFIG.get() else { return };
  let path = &config.token_file;
  let result = match token {
    Some(token) => path
      .parent()
      .map_or(Ok(()), fs::create_dir_all)
      .and_then(|_| {
        fs::OpenOptions::new()
          .write(true)
          .create(true)
          .truncate(true)
          .mode(0o600)
          .open(path)?
          .write_all(token.as_bytes())
      }),
    None if path.exists() => fs::remove_file(path),
    None => Ok(()),
  };
  if let Err(e) = result {
    eprintln!("Failed to save the permission to press keys: {}", e);
  }
}
