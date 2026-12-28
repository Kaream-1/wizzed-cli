# Windows only: holds the programs that wz starts, so that none of them can stay behind (Spec 01, section 8).
# A job object keeps every program that comes out of wz, also one whose own starter has already ended.
# Started by process-tree.js. Prints "ready", and answers each line it reads. "stop" stops all of them: "stopped", or "left" and what stayed or went wrong.
# "close" does the same, and then waits: what wz starts from now on is left alone. "open" begins again: "ready", or "busy" if something else is in the job.
param([int]$owner)
$ErrorActionPreference = 'Stop'

# The functions of Windows are declared in memory. Add-Type would start a compiler, which takes a second
# and fails if the temporary folder has non-English letters in its name.
$module = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'WizzedTree'), 'Run').DefineDynamicModule('WizzedTree')
$type = $module.DefineType('Kernel', 'Public, Class')
function Add-Function([string]$name, [type]$result, [type[]]$words) {
  $f = $type.DefinePInvokeMethod($name, 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', $result, $words, 'Winapi', 'Unicode')
  $f.SetImplementationFlags('PreserveSig')
}
$handle = [IntPtr]
Add-Function 'CreateJobObjectW' $handle @($handle, $handle)
Add-Function 'AssignProcessToJobObject' ([bool]) @($handle, $handle)
Add-Function 'IsProcessInJob' ([bool]) @($handle, $handle, [int].MakeByRefType())
Add-Function 'QueryInformationJobObject' ([bool]) @($handle, [int], $handle, [int], $handle)
Add-Function 'OpenProcess' $handle @([int], [bool], [int])
Add-Function 'TerminateProcess' ([bool]) @($handle, [int])
Add-Function 'WaitForSingleObject' ([int]) @($handle, [int])
Add-Function 'CloseHandle' ([bool]) @($handle)
$kernel = $type.CreateType()

$none = [IntPtr]::Zero
$terminate = 0x1; $setQuota = 0x100; $query = 0x1000; $synchronize = 0x100000; $listOfIds = 3
$most = 8192; $size = 8 + $most * [IntPtr]::Size
$limit = 10000 # Milliseconds. process-tree.js waits 30 seconds for the answer.
$buffer = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)

$job = $kernel::CreateJobObjectW($none, $none)
$process = $kernel::OpenProcess($terminate -bor $setQuota, $false, $owner)
if ($job -eq $none -or $process -eq $none -or -not $kernel::AssignProcessToJobObject($job, $process)) { throw 'wz cannot be held' }
[void]$kernel::CloseHandle($process)

function Get-Others {
  if (-not $kernel::QueryInformationJobObject($job, $listOfIds, $buffer, $size, $none)) { throw 'The list cannot be read' }
  $count = [Runtime.InteropServices.Marshal]::ReadInt32($buffer, 4)
  for ($i = 0; $i -lt $count; $i++) {
    $id = [int][Runtime.InteropServices.Marshal]::ReadIntPtr($buffer, 8 + $i * [IntPtr]::Size)
    if ($id -ne $owner) { $id }
  }
}

# Repeated, because a program can start another one while the first is being stopped. With a pause, because one that is just ending
# can still be in the list when it can no longer be opened.
function Stop-Others {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($clock.ElapsedMilliseconds -lt $limit) {
    $ids = @(Get-Others)
    if ($ids.Count -eq 0) { return 'stopped' }
    foreach ($id in $ids) {
      $process = $kernel::OpenProcess($terminate -bor $query -bor $synchronize, $false, $id)
      if ($process -eq $none) { continue }
      $ours = 0 # The number may already belong to another program.
      if ($kernel::IsProcessInJob($process, $job, [ref]$ours) -and $ours) {
        [void]$kernel::TerminateProcess($process, 1)
        [void]$kernel::WaitForSingleObject($process, 1000)
      }
      [void]$kernel::CloseHandle($process)
    }
    Start-Sleep -Milliseconds 10
  }
  'left ' + (@(Get-Others | ForEach-Object { "$_ $((Get-Process -Id $_ -ErrorAction SilentlyContinue).ProcessName)".Trim() }) -join ', ')
}

# A program that has just ended can still be in the list for a moment.
function Open-Again {
  for ($i = 0; $i -lt 5; $i++) { if (@(Get-Others).Count -eq 0) { return 'ready' }; Start-Sleep -Milliseconds 10 }
  'busy'
}

$open = $true
[Console]::Out.WriteLine('ready')
while ($null -ne ($word = [Console]::In.ReadLine())) {
  try { if ($word -eq 'open') { $answer = Open-Again; $open = $answer -eq 'ready' } else { $answer = Stop-Others } } catch { $answer = "left $($_.Exception.Message)" }
  if ($word -eq 'close') { $open = $false }
  [Console]::Out.WriteLine(($answer -replace '\s+', ' '))
}
# wz has ended, perhaps by force.
if ($open) { [void](Stop-Others) }
