# Handoff: pasting on Linux without root (PR 372), to test from Windows 10

Branch `review/pr-372-linux-paste`: the commit of https://github.com/PasteBar/PasteBarApp/pull/372 (by `mevinuu08`, a
draft, from issue 371), with fixes from the review on top.

**It is only a library**, `src-tauri/libs/inputbotlinux`. PasteBar does not call it, and **PasteBar itself does not compile on
Linux yet**. There is no PasteBar window to test on Linux: the program that is tested is a small example that presses the keys.

## Rules

- No merge, push, comment on the PR, GitHub Actions build or upload without the owner's word.
- Do not run anything here with `sudo`, except installing the packages. That it works without root is the point.
- If something fails, find the cause and propose a fix, but report before changing code.

## What the review found, and what was changed

|     | Problem in the PR                                                                                                                                                                                                                                               | Now                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | **Keys in the wrong window.** When the saved permission is no longer valid, a paste opens the question of the desktop. After a late answer the paste was stopped, but the rest of a form (Tab, paste, Enter) was still pressed, in whatever window was in front | Nothing more is pressed, and the session is closed                       |
| 2   | While that question was open, `access()` did not answer. Called from the interface, it would freeze PasteBar                                                                                                                                                    | It answers `NotAsked`                                                    |
| 3   | When the desktop allowed the session without the keyboard, the permission was saved anyway: `access()` said `Allowed`, every paste failed, and the user was never asked again. The session also stayed open                                                     | Nothing is saved, the session is closed, and the user can be asked again |
| 4   | A desktop service that hangs blocked the first call for ever                                                                                                                                                                                                    | 5 seconds at most                                                        |
| 5   | No `press_space`, which forms use since 0.8.2                                                                                                                                                                                                                   | Added                                                                    |

New: `checks/run.sh` with `checks/portal.py` (a fake desktop portal) and `examples/probe.rs`. The original code of the PR fails
the checks for 1 to 5.

## Part 1: Linux checks in WSL (about 10 minutes)

Needs WSL 2 with Ubuntu 22.04 or newer (`wsl --install -d Ubuntu`, and `wsl -l -v` shows version 2). No Linux desktop is needed: the checks
use a virtual screen. Clone inside of Linux, not under `/mnt/c`: there it is slow, and Git for Windows can change the line ends.

```bash
sudo apt-get update
sudo apt-get install -y build-essential curl git xvfb openbox xdotool xclip x11-xkb-utils x11-utils \
  dbus dbus-x11 python3-dbus python3-gi gir1.2-gtk-3.0
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y && . ~/.cargo/env

git clone --branch review/pr-372-linux-paste https://github.com/PasteBar/PasteBarApp.git ~/pastebar-linux
cd ~/pastebar-linux/src-tauri/libs/inputbotlinux
cargo test --locked        # L1
cargo clippy --locked --all-targets
checks/run.sh              # L2
```

|     | Check                           | Expected                         |
| --- | ------------------------------- | -------------------------------- |
| L1  | `cargo test` and `cargo clippy` | 6 tests pass, no warnings        |
| L2  | `checks/run.sh`                 | 20 times PASS, then "All passed" |

## Part 2: a window that you can see, in WSL

Needs WSLg: Windows 10 build 19044 or newer, and WSL from the Microsoft Store (`wsl --update`, then `wsl --version` shows a WSLg version).

```bash
sudo apt-get install -y gedit
cargo run --example paste access     # L3
gedit &
echo -n "from PasteBar" | xclip -selection clipboard
env -u WAYLAND_DISPLAY -u XDG_SESSION_TYPE GDK_BACKEND=x11 gedit --standalone &
env -u WAYLAND_DISPLAY -u XDG_SESSION_TYPE cargo run --example paste     # L4: click into the second gedit within 3 seconds
```

|     | Check                    | Expected                                                                                               |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------ |
| L3  | `access` in WSL as it is | `Unavailable`. WSL uses Wayland but has no RemoteDesktop portal, so **this is correct and no failure** |
| L4  | The same with X11        | `Ok(())`, and the text is in the gedit window. Never tried before: report what happens                 |

It cannot paste into Windows programs from WSL, and it is not meant to.

## Part 3: a real Linux desktop (the important one)

WSL cannot show the question of the desktop, so the Wayland part needs a real one: Ubuntu 24.04 or newer in Hyper-V or VirtualBox, or started from
a USB stick with "Try Ubuntu" (nothing is installed on the computer). Choose the normal session, not "Ubuntu on Xorg": `echo $XDG_SESSION_TYPE`
says `wayland`. Install as in part 1, then in `src-tauri/libs/inputbotlinux`:

```bash
cargo build --examples
target/debug/examples/paste ask      # L5
target/debug/examples/paste          # L6: click into the Text Editor within 3 seconds
```

|     | Check                                                                               | Expected                                                                                               |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| L5  | `paste ask`                                                                         | The desktop asks once. After allowing: `Allowed`. The question is for the keyboard, not for the screen |
| L6  | Copy a text, then `paste`                                                           | It is in the Text Editor. No question. The sign in the top bar is gone after about 3 seconds           |
| L7  | `paste ask` again                                                                   | `Allowed` at once, without a question                                                                  |
| L8  | Log out and in, `paste ask`, and say no                                             | `NotAsked`, and `paste` presses nothing                                                                |
| L9  | `paste ask`, turn off the switch for the keyboard if the desktop has one, and allow | `NotAsked`, no sign stays in the top bar, and it asks again the next time                              |
| L10 | A keyboard that is not US (French, German, Russian first)                           | L6 works                                                                                               |
| L11 | Hold Shift while it pastes                                                          | Known limit on Wayland: the app can get Ctrl+Shift+V. Report what happens                              |
| L12 | L5 to L7 on KDE Plasma (Kubuntu or KDE neon)                                        | As on GNOME. Nobody tried it yet                                                                       |
| L13 | L6 with a terminal in front                                                         | Nothing, or `^V`: terminals paste with Ctrl+Shift+V. Known limit                                       |

The example keeps its permission in `$XDG_RUNTIME_DIR/inputbotlinux-example`, which is emptied at logout.

## Part 4: Windows does not change

In a normal Windows checkout of the branch, with the interface built (`npm ci`, then `npm run build` in `packages/pastebar-app-ui`):

|     | Check                                                    | Expected                                                                           |
| --- | -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| W1  | `git diff --stat origin/main...HEAD`                     | Only `src-tauri/Cargo.lock`, files in `src-tauri/libs/inputbotlinux` and this file |
| W2  | In `src-tauri`: `cargo tree --locked -i inputbotlinux`   | Not in the tree (an error or a warning that nothing was printed)                   |
| W3  | In `src-tauri`: `cargo test --locked`                    | Passes, as on `main`                                                               |
| W4  | Start a debug build, paste from Quick Paste into Notepad | Works as before                                                                    |

## Report

Windows build and `wsl --version`, the Linux version and desktop, X11 or Wayland, a real computer or a virtual one, the commit, then each of L1 to
L13 and W1 to W4 with passed, failed or not tested. For a failure: the steps and the whole output.

## Already checked on a Mac

|                                                                                   | Result                                                                                                        |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Dependencies of PasteBar, with features, before and after the PR                  | The same for macOS (Apple Silicon, Intel) and Windows (x64, ARM64)                                            |
| `cargo check` of PasteBar on macOS                                                | Passes, and does not build this library                                                                       |
| L1 and L2 in Docker (ARM64), Debian 13 and a fresh Ubuntu 24.04, as a normal user | Pass, 20 of 20                                                                                                |
| `checks/run.sh` with the original code of the PR                                  | 5 fail: problems 1 to 5 above                                                                                 |
| `cargo check` of PasteBar on Linux                                                | **Fails, before and after.** Before: `zbus`, which the PR fixes. Now: `libs/mid-hardware-id`. More can follow |
| Merge into `main` (0.8.2) and `feat/windows-portable-mode`                        | No conflicts                                                                                                  |

Not tested: a real portal (only the fake one), a screen, WSL, KDE, x86-64.
