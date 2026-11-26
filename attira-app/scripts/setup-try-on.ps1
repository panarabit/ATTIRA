$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$attiraEngine = '.tryon'
$attiraPython = Join-Path $attiraEngine 'venv/Scripts/python.exe'
$attiraSource = Join-Path $attiraEngine 'fashn'
$attiraCommit = '7c0f10af3f91ad4048fe9729c470a13ef905d25a'

if (!(Test-Path -LiteralPath $attiraPython)) {
    py -3.12 -m venv (Join-Path $attiraEngine 'venv')
    if ($LASTEXITCODE -ne 0) { throw 'Instala Python 3.12 para el generador local.' }
}
if (!(Test-Path -LiteralPath (Join-Path $attiraSource '.git'))) {
    git clone --no-checkout https://github.com/fashn-AI/fashn-vton-1.5.git $attiraSource
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo descargar FASHN VTON.' }
}
git -C $attiraSource checkout --detach $attiraCommit
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la versión fijada de FASHN VTON.' }

& $attiraPython -m pip install torch==2.9.1 torchvision==0.24.1 --index-url https://download.pytorch.org/whl/cu128
if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar PyTorch con CUDA.' }
& $attiraPython -m pip install $attiraSource
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias de FASHN VTON.' }

$env:HF_HUB_DISABLE_TELEMETRY = '1'
$attiraHub = Join-Path $attiraEngine 'venv/Scripts/hf.exe'
& $attiraHub download fashn-ai/fashn-vton-1.5 model.safetensors --revision 7720683 --local-dir .tryon/weights
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron descargar los pesos del generador.' }
& $attiraHub download fashn-ai/DWPose yolox_l.onnx dw-ll_ucoco_384.onnx --revision 548b5df25b84d9f4aac0611dfa1c2a7a12f15571 --local-dir .tryon/weights/dwpose
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron descargar los pesos de pose.' }
& $attiraHub download fashn-ai/fashn-human-parser config.json model.safetensors --revision d1ba17cf9a6f5bb4b43afce4a10987f8813d76a4 --local-dir .tryon/weights/parser
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron descargar los pesos de segmentación.' }
