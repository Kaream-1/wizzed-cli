@rem Installs Wizzed on Windows: a double click is enough. Options: see install.js.
@rem The module path of a newer PowerShell would hide commands of the one that every Windows has.
@setlocal & set "PSModulePath="
@"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
