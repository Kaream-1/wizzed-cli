@rem Starts wz with the runtime that Wizzed brings. The installer writes the version in place of the braces.
@"%~dp0..\app\{version}\runtime\node.exe" "%~dp0..\app\{version}\core\cli.js" %*
