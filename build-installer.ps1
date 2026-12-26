param([string]$SigningThumbprint)
function Set-AksharaSignature([string]$File){
    if (!$SigningThumbprint){return}
    $cert=Get-Item -LiteralPath "Cert:\CurrentUser\My\$SigningThumbprint"
    if (!$cert.HasPrivateKey -or $cert.NotAfter -lt (Get-Date)){throw 'Invalid signing key'}
    $result=Set-AuthenticodeSignature -FilePath $File -Certificate $cert -HashAlgorithm SHA256 -IncludeChain Signer
    $read=Get-AuthenticodeSignature -LiteralPath $File
    if ($read.SignerCertificate.Thumbprint -ne $SigningThumbprint -or $read.Status -notin 'Valid','UnknownError','NotTrusted'){throw "Signature failed on $File ($($read.Status))"}
    Write-Host $File $read.SignerCertificate.Subject $read.Status $read.StatusMessage
}
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
.\voice-assets.ps1
$vc=Join-Path $PWD 'packaging\VC_redist.x64.exe'
if (!(Test-Path $vc)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $vc
}
$vcSig=Get-AuthenticodeSignature -LiteralPath $vc
if ($vcSig.Status -ne 'Valid' -or $vcSig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*') {
    throw 'Invalid Microsoft Visual C++ installer'
}
$compiler = Join-Path $PWD 'packaging\compiler\ISCC.exe'
if (!(Test-Path $compiler)) { $compiler=(Get-Command ISCC.exe).Source }
$runtime=Join-Path $PWD 'packaging\WebView2-x64.exe'
if (!(Test-Path $runtime)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://go.microsoft.com/fwlink/?linkid=2124701' -OutFile $runtime
}
$sig=Get-AuthenticodeSignature -LiteralPath $runtime
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*' -or (Get-Item $runtime).Length -lt 100MB) {
    throw 'Expected a Microsoft-signed offline x64 WebView2 package'
}
if (Test-Path '.cargo\bin\cargo.exe') {
    $env:RUSTUP_HOME = "$PSScriptRoot\.rustup"
    $env:CARGO_HOME = "$PSScriptRoot\.cargo"
    $env:Path = "$env:CARGO_HOME\bin;C:\msys64\ucrt64\bin;$env:Path"
}
cargo build --release --locked --offline
if ($LASTEXITCODE) {throw 'Rust build failed'}
$fonts=Get-ChildItem -LiteralPath 'Telugu typing\AnuSM\ttf' -Filter '*.ttf' -File
if ($fonts.Count -ne 105) {throw 'Expected 105 licensed Anu fonts'}
foreach ($lang in @('telugu','hindi','tamil','kannada')) {
    $count=@{telugu=4;hindi=1;tamil=5;kannada=4}[$lang]
    foreach ($i in 1..$count) {
        if (!(Test-Path -LiteralPath "Telugu typing\AnuSM\$($lang)_$i.key")) {throw "Missing $lang table $i"}
    }
}
Set-AksharaSignature 'target\release\akshara.exe'
# Build under a unique name so an interrupted resource update leaves the last release intact.
$stage = New-Item -ItemType Directory -Path (Join-Path $PWD ('target\setup-' + [guid]::NewGuid()))
for ($attempt=1; $attempt -le 3; $attempt++) {
    & $compiler /Q "/O$($stage.FullName)" 'packaging\setup.iss'
    if (!$LASTEXITCODE) {break}
    if ($attempt -eq 3) {throw 'Setup build failed'}
    Start-Sleep -Seconds 3
}
$built = Join-Path $stage.FullName 'Akshara-Setup-x64.exe'
Set-AksharaSignature $built
New-Item -ItemType Directory -Path Release -Force | Out-Null
Copy-Item -LiteralPath $built -Destination 'Release\Akshara-Setup-x64.exe' -Force
Get-FileHash -LiteralPath 'Release\Akshara-Setup-x64.exe' | Format-List
