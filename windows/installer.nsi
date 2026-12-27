; The installer. Made by windows/build.mjs, which passes VERSION, APP (the folder to install), ICON, SIDE (the picture), FONTS and OUT.
; Silent: karaoke-party-<version>.exe /S [/NOFIREWALL] [/D=<folder>]
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include MUI2.nsh
!include FileFunc.nsh
!include LogicLib.nsh
!include WinVer.nsh
!include x64.nsh

!define NAME "คาราโอเกะปาร์ตี้"
!define ID "KaraokeParty"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ID}"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$PROGRAMFILES64\${ID}"
ManifestDPIAware true
RequestExecutionLevel admin            ; for Program Files, and to let phones through the firewall
ShowInstDetails nevershow
ShowUninstDetails nevershow
BrandingText "Powered by Mr.KKD · www.kpwebappstudio.tech"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1054 "ProductName" "${NAME}"
VIAddVersionKey /LANG=1054 "FileDescription" "ติดตั้ง${NAME}"
VIAddVersionKey /LANG=1054 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1054 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1054 "CompanyName" "Mr.KKD · KP Webapp Studio"
VIAddVersionKey /LANG=1054 "LegalCopyright" "kpcrmv4 · PolyForm Noncommercial 1.0.0"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDE}"
; Windows breaks a Thai line anywhere, even inside a word, so the lines are broken here.
!define MUI_WELCOMEPAGE_TITLE "ติดตั้ง${NAME}"
!define MUI_WELCOMEPAGE_TEXT "คอมเครื่องนี้จะเป็นทั้งจอคาราโอเกะและที่เก็บคิวเพลง$\r$\nไม่ต้องสมัครอะไร เพื่อนสแกน QR เข้าห้องได้เลย$\r$\n$\r$\nตัวติดตั้งจะอนุญาตโปรแกรมนี้ในไฟร์วอลล์ของ Windows$\r$\nเพื่อให้มือถือใน Wi-Fi เดียวกันเข้าได้$\r$\nและจะเอาออกให้เมื่อถอนการติดตั้ง$\r$\n$\r$\nใช้ ดัดแปลง และแจกต่อได้ฟรี$\r$\nแต่ห้ามขายหรือใช้หารายได้$\r$\n(PolyForm Noncommercial 1.0.0)"
!define MUI_FINISHPAGE_TITLE "ติดตั้งเสร็จแล้ว"
!define MUI_FINISHPAGE_TEXT "เปิดได้จากไอคอนบนเดสก์ท็อปหรือเมนู Start$\r$\n$\r$\nต้องต่ออินเทอร์เน็ตตอนใช้$\r$\nเพราะเพลงเล่นจาก YouTube"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!define MUI_FINISHPAGE_LINK "Powered by Mr.KKD · www.kpwebappstudio.tech"
!define MUI_FINISHPAGE_LINK_LOCATION "https://www.kpwebappstudio.tech"
!define MUI_FINISHPAGE_RUN_TEXT "เปิด${NAME}เลย"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Thai"
SetFont /LANG=1054 "Noto Sans Thai" 8

; Lends the font to this window only (0x10). Nothing is added to the computer's own fonts.
!macro LoadFont
  InitPluginsDir
  File "/oname=$PLUGINSDIR\Regular.ttf" "${FONTS}\NotoSansThai-Regular.ttf"
  File "/oname=$PLUGINSDIR\Bold.ttf" "${FONTS}\NotoSansThai-Bold.ttf"
  System::Call 'gdi32::AddFontResourceExW(w "$PLUGINSDIR\Regular.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceExW(w "$PLUGINSDIR\Bold.ttf", i 0x10, p 0)'
!macroend

; The program holds this name while it is open; its files cannot be replaced then.
!macro WaitClosed
  ${Do}
    System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\${ID}") p .r0'
    ${If} $0 P= 0
      ${ExitDo}
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME}เปิดอยู่ ปิดโปรแกรมก่อน แล้วกดลองใหม่" /SD IDCANCEL IDRETRY +3
      SetErrorLevel 3
      Quit
  ${Loop}
!macroend

; Only what this installer put there. $INSTDIR itself goes only when empty: someone may have chosen a folder with other things in it.
!macro RemoveApp
  RMDir /r "$INSTDIR\site"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\supabase"
  RMDir /r "$INSTDIR\scripts"
  RMDir /r "$INSTDIR\windows"
  Delete "$INSTDIR\Karaoke.exe"
  Delete "$INSTDIR\node.exe"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\THIRD-PARTY.txt"
!macroend

!macro CloseDoor
  nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="${ID}"'
  Pop $0
!macroend

; Through Explorer: the program itself must not run as administrator.
Function Launch
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\Karaoke.exe"'
FunctionEnd

Function .onInit
  !insertmacro LoadFont
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "ใช้ได้กับ Windows 10 หรือ 11 แบบ 64 บิต" /SD IDOK
    Quit
  ${EndIf}
  SetRegView 64
  SetShellVarContext all
FunctionEnd

Function un.onInit
  !insertmacro LoadFont
  SetRegView 64
  SetShellVarContext all
FunctionEnd

Section
  !insertmacro WaitClosed
  !insertmacro RemoveApp
  SetOutPath "$INSTDIR"
  File /r "${APP}\*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\Karaoke.exe"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\Karaoke.exe"

  ${GetParameters} $1
  ClearErrors
  ${GetOptions} $1 "/NOFIREWALL" $2
  ${If} ${Errors}
    !insertmacro CloseDoor
    ; this program only, and only from the same network
    nsExec::Exec '"$SYSDIR\netsh.exe" advfirewall firewall add rule name="${ID}" dir=in action=allow program="$INSTDIR\node.exe" protocol=TCP profile=any remoteip=localsubnet enable=yes'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONINFORMATION "ติดตั้งแล้ว แต่ตั้งไฟร์วอลล์ให้ไม่ได้$\r$\nถ้ามือถือสแกนแล้วไม่ขึ้น$\r$\nให้เลือกเข้าผ่าน Cloudflare ในโปรแกรม" /SD IDOK
    ${EndIf}
  ${EndIf}

  WriteRegStr HKLM "${UNKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKLM "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNKEY}" "Publisher" "Mr.KKD · KP Webapp Studio"
  WriteRegStr HKLM "${UNKEY}" "DisplayIcon" "$INSTDIR\Karaoke.exe"
  WriteRegStr HKLM "${UNKEY}" "URLInfoAbout" "https://github.com/kpcrmv4/karaoke-party"
  WriteRegStr HKLM "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKLM "${UNKEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKLM "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${UNKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  !insertmacro WaitClosed
  !insertmacro RemoveApp
  !insertmacro CloseDoor
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${UNKEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "ลบห้อง คิวเพลง และคีย์ YouTube$\r$\nที่เก็บไว้ในคอมเครื่องนี้ด้วยไหม" /SD IDNO IDNO keep
    SetShellVarContext current
    RMDir /r "$LOCALAPPDATA\${ID}"
  keep:
SectionEnd
