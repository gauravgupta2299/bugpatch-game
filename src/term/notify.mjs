import { spawn as nodeSpawn } from 'node:child_process';

// Desktop notification: returns the escape string to write (OSC 9, tmux passthrough, bell);
// with `local`, also fires the OS notifier in the background.
// Windows only shows toasts from a registered app id: borrow PowerShell's, which every Windows has.
const WIN_APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';
const WIN_TOAST = `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; $x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $t = $x.GetElementsByTagName('text'); $t[0].AppendChild($x.CreateTextNode('bugpatch')) > $null; $t[1].AppendChild($x.CreateTextNode($env:BUGPATCH_NOTIFY)) > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${WIN_APP_ID}').Show([Windows.UI.Notifications.ToastNotification]::new($x))`;

export function notify(msg, { tmux = false, bell = false, local = false, platform = process.platform, spawn = nodeSpawn } = {}) {
  const clean = String(msg).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200);
  let s = `\x1b]9;${clean}\x07`;
  if (tmux) s = `\x1bPtmux;${s.replace(/\x1b/g, '\x1b\x1b')}\x1b\\`;
  if (bell) s += '\x07';
  if (local) {
    // The message is passed as data (an argument after `--`, or an environment variable), never spliced into a script.
    const cmd = platform === 'darwin' ? ['osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "bugpatch"', '-e', 'end run', '--', clean]]
      : platform === 'linux' ? ['notify-send', ['--', 'bugpatch', clean]]
      : platform === 'win32' ? ['powershell', ['-NoProfile', '-NonInteractive', '-c', WIN_TOAST]] : null;
    const env = platform === 'win32' ? { ...process.env, BUGPATCH_NOTIFY: clean } : process.env;
    if (cmd) try { const ch = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true, env }); ch.on('error', () => { }); ch.unref(); } catch { }
  }
  return s;
}
