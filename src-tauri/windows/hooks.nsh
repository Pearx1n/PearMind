!include LogicLib.nsh

!define MUI_CUSTOMFUNCTION_GUIINIT PearMindMigrateLegacyUninstall

Function PearMindMigrateLegacyUninstall
  ; Legacy v2.x custom Rust installer wrote HKCU\...\Uninstall\PearMind without MainBinaryName.
  ; .onInit has already restored $INSTDIR from UninstallString. Remove the incompatible legacy
  ; registry key before PageReinstall so Tauri does not invoke the non-NSIS Uninstall.exe with `_?=`.
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PearMind" "UninstallString"
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PearMind" "MainBinaryName"
  ${If} $0 != ""
  ${AndIf} $1 == ""
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PearMind"
  ${EndIf}
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Pearmin"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\MindSpace"
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  ; Clean up legacy v2.7.x unpacked runtime files when upgrading in place
  IfFileExists "$INSTDIR\WebView2Loader.dll" 0 +2
    Delete "$INSTDIR\WebView2Loader.dll"
  IfFileExists "$INSTDIR\PearMind.ico" 0 +2
    Delete "$INSTDIR\PearMind.ico"
  IfFileExists "$INSTDIR\www\index.html" 0 +2
    RMDir /r "$INSTDIR\www"
  IfFileExists "$INSTDIR\Uninstall.exe" 0 +2
    Delete "$INSTDIR\Uninstall.exe"
!macroend
