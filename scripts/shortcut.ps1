# Creates a "MiniPlayer" shortcut on the desktop that starts the widget.
$root = Split-Path $PSScriptRoot -Parent
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\MiniPlayer.lnk")
$lnk.TargetPath = Join-Path $root 'node_modules\electron\dist\electron.exe'
$lnk.Arguments = "`"$root`""
$lnk.WorkingDirectory = $root
$lnk.IconLocation = Join-Path $root 'assets\icon.ico'
$lnk.Description = 'MiniPlayer (Ctrl+Alt+M to hide/show)'
$lnk.Save()
Write-Host "Shortcut created: $($lnk.FullName)"
