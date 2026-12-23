import { spawn as nodeSpawn } from 'node:child_process';

// Desktop notification: returns the escape string to write (OSC 9, tmux passthrough, bell);
// with `local`, also fires the OS notifier in the background.
export function notify(msg, { tmux = false, bell = false, local = false, platform = process.platform, spawn = nodeSpawn } = {}) {
  const clean = String(msg).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200);
  let s = `\x1b]9;${clean}\x07`;
  if (tmux) s = `\x1bPtmux;${s.replace(/\x1b/g, '\x1b\x1b')}\x1b\\`;
  if (bell) s += '\x07';
  if (local) {
    const q = clean.replace(/[\\"]/g, '');
    const ps = q.replace(/'/g, "''");
    const toast = `[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; $x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $t = $x.GetElementsByTagName('text'); $t[0].AppendChild($x.CreateTextNode('bugpatch')) > $null; $t[1].AppendChild($x.CreateTextNode('${ps}')) > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('bugpatch').Show([Windows.UI.Notifications.ToastNotification]::new($x))`;
    const cmd = platform === 'darwin' ? ['osascript', ['-e', `display notification "${q}" with title "bugpatch"`]]
      : platform === 'linux' ? ['notify-send', ['bugpatch', clean]]
      : platform === 'win32' ? ['powershell', ['-NoProfile', '-NonInteractive', '-c', toast]] : null;
    if (cmd) try { const ch = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }); ch.on('error', () => { }); ch.unref(); } catch { }
  }
  return s;
}
