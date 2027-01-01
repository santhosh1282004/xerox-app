; Inno Setup script for Bill Pay (Windows 10 & Windows 11, x64).
; Installs per-user with no UAC admin prompt and preserves %APPDATA%\BillPay.

#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

[Setup]
AppId={{8E7B42A1-4B3D-4F92-9A2E-1B0D5C7F9E12}
AppName=Bill Pay
AppVersion={#MyAppVersion}
AppPublisher=Bill Pay
DefaultDirName={localappdata}\Programs\BillPay
DefaultGroupName=Bill Pay
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\release
OutputBaseFilename=BillPay-Windows-Setup
SetupIconFile=..\assets\billpay.ico
UninstallDisplayIcon={app}\BillPay.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional icons:"

[Files]
Source: "..\dist\BillPay\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Bill Pay"; Filename: "{app}\BillPay.exe"
Name: "{autodesktop}\Bill Pay"; Filename: "{app}\BillPay.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\BillPay.exe"; Description: "Launch Bill Pay"; Flags: nowait postinstall skipifsilent

