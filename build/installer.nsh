; The wizard's last page: launch the app, and an opt-out "add a desktop icon" checkbox
; (borrowing MUI's "show readme" checkbox, the standard way to put a second one there)
!macro customFinishPage
  Function StartApp
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
  FunctionEnd

  Function AddDesktopIcon
    CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    WinShell::SetLnkAUMI "$DESKTOP\${SHORTCUT_NAME}.lnk" "${APP_ID}"
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION StartApp
  !define MUI_FINISHPAGE_SHOWREADME
  !define MUI_FINISHPAGE_SHOWREADME_TEXT "Add an icon to the desktop"
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION AddDesktopIcon
  !insertmacro MUI_PAGE_FINISH
!macroend

; an update also runs the old uninstaller, so keep the icon unless it's a real uninstall
!macro customUnInstall
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk"
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${endIf}
!macroend
