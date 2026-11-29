param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$pianoRoot = Split-Path -Parent $PSScriptRoot
$pianoUrl = 'http://localhost:5180/'
$pianoMutex = New-Object System.Threading.Mutex($false, 'Local\PianoLiveLauncher5180')
$pianoLocked = $false

function Test-PianoReady {
    try {
        $response = Invoke-WebRequest -Uri $pianoUrl -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200 -and $response.Content -match '<title>Piano Live'
    } catch { return $false }
}

try {
    try { $pianoLocked = $pianoMutex.WaitOne(30000) }
    catch [System.Threading.AbandonedMutexException] { $pianoLocked = $true }
    if (-not $pianoLocked) { throw 'Le lancement prend trop de temps. Reessaie dans quelques secondes.' }

    if (-not (Test-PianoReady)) {
        $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
        if (-not $node) { throw 'Node.js est introuvable. Il doit etre installe pour lancer Piano Live.' }
        $vite = Join-Path $pianoRoot 'node_modules\vite\bin\vite.js'
        if (-not (Test-Path -LiteralPath $vite)) { throw 'Les fichiers de lancement de Piano Live sont manquants.' }
        $server = Start-Process -FilePath $node -ArgumentList @('"' + $vite + '"', '--host', 'localhost', '--port', '5180', '--strictPort') -WorkingDirectory $pianoRoot -WindowStyle Hidden -PassThru
        $deadline = (Get-Date).AddSeconds(25)
        while (-not (Test-PianoReady)) {
            if ($server.HasExited) { throw 'Le serveur ne peut pas demarrer. Le port 5180 est peut-etre utilise par une autre application.' }
            if ((Get-Date) -gt $deadline) { throw 'Piano Live ne repond pas encore. Reessaie dans quelques secondes.' }
            Start-Sleep -Milliseconds 300
        }
    }
    if (-not $NoBrowser) { Start-Process $pianoUrl }
    Write-Output 'Piano Live est pret.'
} catch {
    if ($NoBrowser) { throw }
    $popup = New-Object -ComObject WScript.Shell
    $null = $popup.Popup($_.Exception.Message, 0, 'Piano Live', 16)
    exit 1
} finally {
    if ($pianoLocked) { $pianoMutex.ReleaseMutex() }
    $pianoMutex.Dispose()
}
