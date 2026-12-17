$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (Test-Path '.cargo\bin\cargo.exe') {
    $env:RUSTUP_HOME = "$PSScriptRoot\.rustup"
    $env:CARGO_HOME = "$PSScriptRoot\.cargo"
    $env:Path = "$env:CARGO_HOME\bin;C:\msys64\ucrt64\bin;$env:Path"
}
cargo build --release --locked
if ($LASTEXITCODE -ne 0) { throw 'Rust build failed' }
Copy-Item -LiteralPath 'target\release\akshara.exe' -Destination 'Akshara.exe' -Force
$loader = Get-Item "$env:CARGO_HOME\registry\src\*\webview2-com-sys-0.38.2\x64\WebView2Loader.dll" | Select-Object -First 1
Copy-Item -LiteralPath $loader.FullName -Destination 'WebView2Loader.dll' -Force
