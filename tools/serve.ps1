# Tiny static file server, this PC only (http://localhost). No install, no admin rights needed.
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$mime = @{'.html'='text/html; charset=utf-8';'.js'='text/javascript; charset=utf-8';'.mjs'='text/javascript; charset=utf-8';'.json'='application/json; charset=utf-8';'.css'='text/css; charset=utf-8';'.svg'='image/svg+xml';'.jpg'='image/jpeg';'.png'='image/png';'.webp'='image/webp';'.glb'='model/gltf-binary';'.wasm'='application/wasm';'.ogg'='audio/ogg';'.mp3'='audio/mpeg';'.woff2'='font/woff2'}
$listener = $null
foreach ($port in 8137..8147) {
  try { $l = New-Object System.Net.HttpListener; $l.Prefixes.Add("http://localhost:$port/"); $l.Start(); $listener = $l; break } catch { }
}
if (-not $listener) { Write-Host 'No free port between 8137 and 8147.'; exit 1 }
$url = "http://localhost:$port/index.html"
Write-Host "LAI XE is running at $url"
Write-Host 'Use Chrome or Edge. Close this window to stop.'
$opened = $false
foreach ($exe in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe","${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe","$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe","${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
  if (Test-Path $exe) { Start-Process $exe $url; $opened = $true; break }
}
if (-not $opened) { Start-Process $url }
# Runspace pool so large files don't block small ones
$pool = [runspacefactory]::CreateRunspacePool(1, 8); $pool.Open()
$work = {
  param($c, $root, $mime)
  try {
    $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $f = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if (-not $f.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -or -not [IO.File]::Exists($f)) { $c.Response.StatusCode = 404 }
    else {
      $m = $mime[[IO.Path]::GetExtension($f).ToLower()]; if (-not $m) { $m = 'application/octet-stream' }
      $c.Response.ContentType = $m; $c.Response.Headers['Cache-Control'] = 'no-cache'
      $s = [IO.File]::OpenRead($f); $c.Response.ContentLength64 = $s.Length
      try { $s.CopyTo($c.Response.OutputStream) } finally { $s.Close() }
    }
  } catch { } finally { try { $c.Response.Close() } catch { } }
}
while ($listener.IsListening) {
  $c = $listener.GetContext()
  $ps = [powershell]::Create(); $ps.RunspacePool = $pool
  [void]$ps.AddScript($work).AddArgument($c).AddArgument($root).AddArgument($mime); [void]$ps.BeginInvoke()
}
