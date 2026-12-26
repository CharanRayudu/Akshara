# Build-time check only. No model downloads at installation or runtime.
$ErrorActionPreference='Stop'
$assets=@{
    'asr-license.txt' = '9313d2b456239c74d90ae38dc665168ccdd01ca74bef93a79e7ee2e5c579b3b6'
    'decoder_joint-model.onnx' = 'c784bced8585dacb387156ae58764852d9e5e35efcdb17002fcc7894fb478a0c'
    'encoder-model.onnx' = '55380a85bf4f138e7443027fc2085505eff9b22f103e3a5ff581d3996d7cfbf1'
    'nemo80.onnx' = '41bcbf3a94e54d753bff7807524998cd6d66517ceac4ece4fdda60fec305a006'
    'onnxruntime.dll' = '443c0065fcdba17618ddef05050308f4b471893c5c7da0337d6957c9073ad8a7'
    'runtime-license.txt' = 'c250d6278f0b47a6439fb7592b08b58a55eb9f535aa49a1db63211c3f982b674'
    'ThirdPartyNotices.txt' = 'bf8073fd6a112ac2a656bb60799652127e881689e51d37ad20df446cd5188b2d'
    'vocab.txt' = '2f915352a1589f34af9251801804b43c558f429504b9c42c56d2d71d4eafcea0'
}
foreach ($file in $assets.Keys) {
    $path=Join-Path $PSScriptRoot "voice\$file"
    if (!(Test-Path -LiteralPath $path) -or (Get-FileHash -LiteralPath $path).Hash -ne $assets[$file]) {
        throw "Missing or unexpected Voice asset $file. See README.md."
    }
}
