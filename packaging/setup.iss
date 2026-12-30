[Setup]
AppId=Akshara.PublicationStudio.x64
AppName=Akshara
AppPublisher=Charan Rayudu
SetupIconFile=akshara.ico
VersionInfoCompany=Charan Rayudu
AppVersion=0.8.11
VersionInfoVersion=0.8.11.0
DefaultDirName={localappdata}\Programs\Akshara
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
MinVersion=10.0.19041
DisableProgramGroupPage=yes
DisableDirPage=yes
DisableWelcomePage=no
UsePreviousAppDir=yes
UninstallDisplayIcon={app}\Akshara.exe
OutputDir=..\Release
OutputBaseFilename=Akshara-Setup-x64
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
ChangesAssociations=yes
SetupLogging=yes
[Files]
Source: "..\voice\asr-license.txt"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\decoder_joint-model.onnx"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\encoder-model.onnx"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\nemo80.onnx"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\onnxruntime.dll"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\runtime-license.txt"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\ThirdPartyNotices.txt"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "..\voice\vocab.txt"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "VC_redist.x64.exe"; Flags: dontcopy nocompression
Source: "..\Voice-Notices.txt"; DestDir: "{app}\voice"; Flags: ignoreversion
Source: "WebView2-x64.exe"; Flags: dontcopy nocompression
Source: "..\target\release\akshara.exe"; DestDir: "{app}"; DestName: "Akshara.exe"; Flags: ignoreversion
Source: "..\WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\ucrt64\bin\pmd2svg.exe"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\libgcc_s_seh-1.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\libstdc++-6.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\librevenge-0.0.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\librevenge-stream-0.0.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\libwinpthread-1.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\bin\libz-1.dll"; DestDir: "{app}\ucrt64\bin"; Flags: ignoreversion
Source: "..\ucrt64\share\licenses\*"; DestDir: "{app}\licenses\msys"; Flags: recursesubdirs ignoreversion
Source: "..\Telugu typing\AnuSM\ttf\*.ttf"; DestDir: "{app}\Telugu typing\AnuSM\ttf"; Flags: ignoreversion
Source: "..\Telugu typing\AnuSM\telugu_?.key"; DestDir: "{app}\Telugu typing\AnuSM"; Flags: ignoreversion
Source: "..\Telugu typing\AnuSM\kannada_?.key"; DestDir: "{app}\Telugu typing\AnuSM"; Flags: ignoreversion
Source: "..\Telugu typing\AnuSM\tamil_?.key"; DestDir: "{app}\Telugu typing\AnuSM"; Flags: ignoreversion
Source: "..\Telugu typing\AnuSM\hindi_1.key"; DestDir: "{app}\Telugu typing\AnuSM"; Flags: ignoreversion
Source: "..\OFL.txt"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "..\languages\LICENSE.txt"; DestDir: "{app}\licenses"; DestName: "Noto.txt"; Flags: ignoreversion
Source: "..\Keyman-LICENSE.md"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "..\libpagemaker-0.0.5.tar.xz"; DestDir: "{app}\licenses\source"; Flags: ignoreversion
Source: "..\libpagemaker-0.0.5\src\lib\PMDParser.cpp"; DestDir: "{app}\licenses\source"; Flags: ignoreversion
Source: "..\libpagemaker-0.0.5\src\lib\PMDCollector.cpp"; DestDir: "{app}\licenses\source"; Flags: ignoreversion
Source: "..\libpagemaker-0.0.5\src\lib\PMDCollector.h"; DestDir: "{app}\licenses\source"; Flags: ignoreversion
Source: "QuickStart.txt"; DestDir: "{app}"; Flags: ignoreversion
[Icons]
Name: "{userprograms}\Akshara"; Filename: "{app}\Akshara.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\Akshara"; Filename: "{app}\Akshara.exe"; WorkingDir: "{app}"
[Registry]
Root: HKCU; Subkey: "Software\Classes\.pmd\OpenWithProgids"; ValueType: string; ValueName: "Akshara.Publication"; ValueData: ""; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\Akshara.Publication"; ValueType: string; ValueData: "Akshara Publication"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Akshara.Publication\DefaultIcon"; ValueType: string; ValueData: "{app}\Akshara.exe,0"
Root: HKCU; Subkey: "Software\Classes\Akshara.Publication\shell\open\command"; ValueType: string; ValueData: """{app}\Akshara.exe"" ""%1"""
[Run]
Filename: "{app}\Akshara.exe"; Description: "Launch Akshara"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent
[Code]
function RuntimeAt(Root: Integer; Base: String): Boolean;
var
  V: String;
begin
  Result := False;
  if not RegQueryStringValue(Root, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) then exit;
  if StrToIntDef(Copy(V, 1, Pos('.', V)-1), 0) < 120 then exit;
  Result := FileExists(ExpandConstant(Base) + '\Microsoft\EdgeWebView\Application\' + V + '\msedgewebview2.exe');
end;

function RuntimeReady: Boolean;
begin
  Result := RuntimeAt(HKLM32, '{commonpf32}') or RuntimeAt(HKCU, '{localappdata}');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Status: Integer;
begin
  Result := '';
  if not (FileExists(ExpandConstant('{sys}\msvcp140.dll')) and
          FileExists(ExpandConstant('{sys}\msvcp140_1.dll')) and
          FileExists(ExpandConstant('{sys}\vcruntime140.dll')) and
          FileExists(ExpandConstant('{sys}\vcruntime140_1.dll'))) then begin
    WizardForm.PreparingLabel.Caption := 'Installing Microsoft Visual C++ for offline voice...';
    ExtractTemporaryFile('VC_redist.x64.exe');
    if not Exec(ExpandConstant('{tmp}\VC_redist.x64.exe'), '/install /passive /norestart', '', SW_SHOW, ewWaitUntilTerminated, Status)
       or ((Status <> 0) and (Status <> 3010) and (Status <> 1638)) then begin
      Result := 'Microsoft Visual C++ setup failed. Windows returned ' + IntToStr(Status);
      exit;
    end;
    if Status = 3010 then NeedsRestart := True;
  end;
  if RuntimeReady then begin
    Log('Existing WebView2 runtime verified');
    exit;
  end;
  WizardForm.PreparingLabel.Caption := 'Installing the included Microsoft WebView2 Runtime. Please wait...';
  ExtractTemporaryFile('WebView2-x64.exe');
  if not Exec(ExpandConstant('{tmp}\WebView2-x64.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Status) then begin
    Result := 'Windows could not start the included Microsoft WebView2 installer. ' + SysErrorMessage(Status);
    exit;
  end;
  Log(Format('Microsoft WebView2 setup returned %d', [Status]));
  if Status = 3010 then NeedsRestart := True;
  if not RuntimeReady then
    Result := 'WebView2 could not finish installing. Restart Windows and run this installer again. If your organization restricts software installation, contact your administrator.';
end;
