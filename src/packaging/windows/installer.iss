; Inno Setup script for OpenChrome on Windows.
; Built by scripts/release.sh when ISCC is available, or by hand:
;   iscc /DAppVersion=0.1.0 /DSourceExe=..\..\dist\openchrome-0.1.0-windows-amd64.exe /DExtensionDir=<unzipped extension> installer.iss
; Installs per user (no admin rights), adds the folder to PATH, copies the
; extension to {app}\extension, and registers the native messaging host for
; Chrome, Edge, Brave, Chromium and Vivaldi under HKCU.

#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif
#ifndef SourceExe
  #define SourceExe "..\..\dist\openchrome-" + AppVersion + "-windows-amd64.exe"
#endif

[Setup]
AppId={{6C1C2E4B-5B0F-4E7A-9C2E-0A8F3B7D9E21}
AppName=OpenChrome
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
AppPublisher=Darklight Interactive
AppPublisherURL=https://www.dlimedia.com/
AppSupportURL=https://github.com/DLIMedia/openchrome
AppContact=info@dlimedia.com
AppCopyright=Copyright (C) Darklight Interactive
DefaultDirName={localappdata}\Programs\OpenChrome
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=OpenChrome-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
ChangesEnvironment=yes
UninstallDisplayName=OpenChrome
UninstallDisplayIcon={app}\openchrome.exe

[Files]
Source: "{#SourceExe}"; DestDir: "{app}"; DestName: "openchrome.exe"; Flags: ignoreversion
#ifdef ExtensionDir
Source: "{#ExtensionDir}\*"; DestDir: "{app}\extension"; Flags: ignoreversion recursesubdirs createallsubdirs
#endif

[InstallDelete]
Type: filesandordirs; Name: "{app}\extension"

[Registry]
; Add the install folder to the user's PATH.
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; Check: NeedsAddPath(ExpandConstant('{app}'))

[Run]
Filename: "{app}\openchrome.exe"; Parameters: "install --browser all"; Flags: runhidden waituntilterminated; StatusMsg: "Registering the browser connection..."
#ifdef ExtensionDir
Filename: "{app}\extension"; Description: "Open the extension folder (load it in chrome://extensions with Load unpacked)"; Flags: postinstall shellexec skipifsilent nowait
#endif

[UninstallRun]
Filename: "{app}\openchrome.exe"; Parameters: "uninstall --browser all"; Flags: runhidden waituntilterminated; RunOnceId: "UnregisterHost"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\extension"

[Code]
function NeedsAddPath(Param: string): boolean;
var
  OrigPath: string;
begin
  if not RegQueryStringValue(HKEY_CURRENT_USER, 'Environment', 'Path', OrigPath) then
  begin
    Result := True;
    exit;
  end;
  Result := Pos(';' + Uppercase(Param) + ';', ';' + Uppercase(OrigPath) + ';') = 0;
end;
