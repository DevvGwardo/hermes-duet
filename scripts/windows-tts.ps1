param(
    [Parameter(Mandatory = $true)]
    [string]$Out,
    [string]$Voice = 'Microsoft Zira Desktop'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$text = [Console]::In.ReadToEnd()
if ([string]::IsNullOrWhiteSpace($text)) {
    throw 'No text was provided for speech synthesis.'
}

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voices = @($synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -eq $Voice })
    if ($voices.Count -eq 0) {
        throw "Installed Windows voice not found: $Voice"
    }
    $synth.SelectVoice($Voice)
    $synth.Rate = 0
    $synth.Volume = 100
    $synth.SetOutputToWaveFile($Out)
    $synth.Speak($text)
}
finally {
    $synth.Dispose()
}
