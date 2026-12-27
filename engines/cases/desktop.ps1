# A small window for the planted cases of the engine "desktop": it stores an entry. It closes by itself after three minutes.
param([string]$Title, [string]$State)
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form -Property @{ Text = $Title; Width = 320; Height = 180 }
$entry = New-Object Windows.Forms.TextBox -Property @{ AccessibleName = 'Entry'; Left = 10; Top = 10; Width = 200 }
$said = New-Object Windows.Forms.Label -Property @{ Text = 'Not saved'; Left = 10; Top = 80; Width = 250 }
$form.Controls.AddRange(@($entry, $said))
if ($State -ne 'missing') {
  $save = New-Object Windows.Forms.Button -Property @{ Text = 'Save'; Left = 10; Top = 40 }
  if ($State -ne 'dead') { $save.Add_Click({ $said.Text = 'Stored: ' + $entry.Text }) }
  $form.Controls.Add($save)
}
$end = New-Object Windows.Forms.Timer -Property @{ Interval = 180000 }
$end.Add_Tick({ $form.Close() }); $end.Start()
[void]$form.ShowDialog()
