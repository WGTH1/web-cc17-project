param([int]$ServerPid = 0)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $root '.env'
$form = New-Object System.Windows.Forms.Form
$form.Text = 'EcoQuest | ตั้งค่าคีย์ v2'
$form.ClientSize = [Drawing.Size]::new(590,380)
$form.StartPosition = 'CenterScreen'
$form.Font = [Drawing.Font]::new('Segoe UI',10)
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
function Add-SetupControl($type,$caption,$y,$height){
    $control = New-Object "System.Windows.Forms.$type"
    $control.SetBounds(20,$y,550,$height)
    $control.Text = $caption
    $form.Controls.Add($control)
    return $control
}
$null = Add-SetupControl Label 'Gemini API key   —   สแกนเครื่องใช้ไฟฟ้าและอ่านบิล' 16 26
$gem = Add-SetupControl TextBox '' 43 32
$null = Add-SetupControl Label 'OpenAI API key   —   AI Coach' 84 26
$gpt = Add-SetupControl TextBox '' 112 32
$gem.UseSystemPasswordChar = $true
$gpt.UseSystemPasswordChar = $true
$null = Add-SetupControl Label "บันทึก GEMINI_API_KEY และ OPENAI_API_KEY ลงไฟล์ในเครื่องที่ Git ข้ามไว้`r`n$destination" 156 69
$status = Add-SetupControl Label 'เมื่อยืนยัน ระบบจะบันทึกคีย์และเริ่ม Backend ใหม่ การใช้งาน API อาจมีค่าใช้จ่าย' 230 64
$status.ForeColor = [Drawing.Color]::DarkSlateBlue
$ok = Add-SetupControl Button 'ยืนยันและบันทึกลง .env' 296 38
$cancel = Add-SetupControl Button 'ยกเลิก' 337 32
$cancel.Add_Click({$form.Close()})
$form.CancelButton = $cancel
$ok.Add_Click({
    $a = $gem.Text.Trim()
    $b = $gpt.Text.Trim()
    if ($a -notmatch '^[A-Za-z0-9._~+/=-]{20,}$' -or $a.StartsWith('sk-')){
        $status.Text = 'ตรวจช่องบน Gemini ให้คัดลอกเฉพาะคีย์เต็มจาก Google AI Studio ไม่ใส่ชื่อหรือเครื่องหมายคำพูด'
        return
    }
    if ($b -notmatch '^sk-[A-Za-z0-9._~+/=-]{20,}$'){
        $status.Text = 'ตรวจช่องล่าง OpenAI ให้ใช้คีย์เต็มที่ขึ้นต้นด้วย sk- ไม่ใช่ชื่อคีย์หรือรหัสที่มีจุดไข่ปลา'
        return
    }
    if (Test-Path -LiteralPath $destination){
        $status.Text = 'มีไฟล์ .env เดิมอยู่แล้ว จึงไม่ได้เขียนทับ'
        return
    }
    git -C $root check-ignore --quiet -- .env
    if ($LASTEXITCODE -ne 0){
        $status.Text = 'ไม่สามารถยืนยันได้ว่า Git ข้ามไฟล์ .env จึงยังไม่ได้บันทึก'
        return
    }
    try {
        $stream = [IO.File]::Open($destination,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes("AI_PROVIDER=split`nGEMINI_API_KEY=$a`nOPENAI_API_KEY=$b`n")
            $stream.Write($bytes,0,$bytes.Length)
        } finally { $stream.Dispose() }
    } catch {
        $status.Text = 'เขียนไฟล์ไม่ได้ โปรดตรวจสิทธิ์โฟลเดอร์'
        return
    }
    $gem.Clear()
    $gpt.Clear()
    $ok.Enabled = $false
    $cancel.Text = 'ปิด'
    $status.Text = 'บันทึกแล้ว กำลังตรวจสอบ Backend…'
    $form.Refresh()
    try {
        if ($ServerPid -gt 0) {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ServerPid"
            if ($proc.Name -eq 'python.exe' -and $proc.CommandLine -like '*uvicorn backend.main:app --host 127.0.0.1 --port 8000*' -and
                @((Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue).OwningProcess) -contains $ServerPid) {
                Stop-Process -Id $ServerPid
                Wait-Process -Id $ServerPid -Timeout 5 -ErrorAction SilentlyContinue
            }
        }
        if (!(Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue)) {
            Start-Process -FilePath (Get-Command uv.exe).Source -ArgumentList 'run --with-requirements requirements.txt --no-project python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000' -WorkingDirectory $root -WindowStyle Hidden
        }
        for ($i=0;$i -lt 12;$i++) {
            Start-Sleep -Milliseconds 750
            try { $meta = Invoke-RestMethod 'http://127.0.0.1:8000/api/meta/status' -TimeoutSec 2 } catch { continue }
            if ($meta.vision_provider_mode -eq 'gemini' -and $meta.ai_provider_mode -eq 'openai'){
                $status.Text = 'Backend โหลดคีย์ทั้งสองแล้ว รีเฟรชเว็บเพื่อใช้งาน ยังไม่ได้ทดสอบสิทธิ์หรือโควตา API'
                return
            }
        }
    } catch {}
    $status.Text = 'บันทึกคีย์แล้ว กรุณาเปิด Backend ใหม่ด้วย run-next.bat หลังปิดเซิร์ฟเวอร์เดิม'
})
[void]$form.ShowDialog()
$form.Dispose()
