# Names each window that appears on the screen from now on, until the file <Out>.stop is there: the path of its program, its class and its
# title. Looks 25 times a second, because a console that goes away at once disturbs too.
param([string]$Out)
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Seen {
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  public static List<string[]> All() {
    var all = new List<string[]>();
    EnumWindows((w, m) => {
      if (IsWindowVisible(w)) { var c = new StringBuilder(200); var t = new StringBuilder(200); uint p; GetClassName(w, c, 200); GetWindowText(w, t, 200); GetWindowThreadProcessId(w, out p); all.Add(new[] { w.ToString(), p.ToString(), c.ToString(), t.ToString() }); }
      return true;
    }, IntPtr.Zero);
    return all;
  }
}
"@
$known = @{}; foreach ($w in [Seen]::All()) { $known[$w[0] + '|' + $w[1]] = 1 }
$utf8 = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText($Out, "ready`n", $utf8)
$until = (Get-Date).AddMinutes(10)
while ((Get-Date) -lt $until -and -not (Test-Path -LiteralPath "$Out.stop")) {
  foreach ($w in [Seen]::All()) {
    $key = $w[0] + '|' + $w[1]
    if (-not $known[$key]) { $known[$key] = 1; [IO.File]::AppendAllText($Out, "$((Get-Process -Id $w[1] -ErrorAction SilentlyContinue).Path)|$($w[2])|$($w[3])`n", $utf8) }
  }
  Start-Sleep -Milliseconds 40
}
