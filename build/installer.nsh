; electron-builder assisted installer. Keep the existing app ID and uninstall flow.
!ifndef BUILD_UNINSTALLER
!include "WordFunc.nsh"

!macro studioClassify
  ${If} $studioVersion == ""
  ${OrIf} $studioPath == ""
  ${OrIf} $studioPath != $INSTDIR
  ${OrIfNot} ${FileExists} "$studioPath\${APP_EXECUTABLE_FILENAME}"
  ${OrIfNot} ${FileExists} "$studioPath\${UNINSTALL_FILENAME}"
    StrCpy $studioAction "install"
  ${Else}
    ${VersionCompare} "${VERSION}" "$studioVersion" $0
    ${If} $0 == 1
      StrCpy $studioAction "update"
    ${ElseIf} $0 == 0
      StrCpy $studioAction "repair"
    ${Else}
      StrCpy $studioAction "older"
    ${EndIf}
  ${EndIf}
!macroend

; A single, verified installation already has a scope. Let electron-builder
; handle UAC, explicit scope flags, and machines with both scopes installed.
!macro customInstallMode
  ${IfNot} ${isForAllUsers}
  ${AndIfNot} ${isForCurrentUser}
    ${If} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation == "0"
    ${AndIf} ${FileExists} "$perUserInstallationFolder\${APP_EXECUTABLE_FILENAME}"
    ${AndIf} ${FileExists} "$perUserInstallationFolder\${UNINSTALL_FILENAME}"
      StrCpy $isForceCurrentInstall "1"
    ${ElseIf} $hasPerMachineInstallation == "1"
    ${AndIf} $hasPerUserInstallation == "0"
    ${AndIf} ${FileExists} "$perMachineInstallationFolder\${APP_EXECUTABLE_FILENAME}"
    ${AndIf} ${FileExists} "$perMachineInstallationFolder\${UNINSTALL_FILENAME}"
      StrCpy $isForceMachineInstall "1"
    ${EndIf}
  ${EndIf}
!macroend

; Own the directory page so the update screen and the normal directory picker
; share NSIS space checks, navigation and the same installation section.
!macro customPageAfterChangeDir
  Var studioVersion
  Var studioPath
  Var studioAction
  Var studioHeading
  Var studioButton
  Var studioBody
  Var studioProgress
  Var studioDone

  Function StudioDetect
    ReadRegStr $studioPath SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ReadRegStr $studioVersion SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    !insertmacro studioClassify
  FunctionEnd

  Function StudioDirectoryPre
    Call StudioDetect
    ${If} ${isUpdated}
      Abort
    ${EndIf}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE StudioDirectoryPre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW StudioDirectoryShow
  !insertmacro MUI_PAGE_DIRECTORY

  Function StudioDirectoryShow
    ${If} $studioAction == "install"
      Return
    ${EndIf}
    ${If} $LANGUAGE == 1049
      StrCpy $studioHeading "Обновление Overlay Studio"
      StrCpy $studioButton "Обновить"
      StrCpy $studioProgress "Обновление файлов приложения…"
      StrCpy $studioDone "Overlay Studio обновлена"
      StrCpy $studioBody "Нажмите «Обновить», чтобы перейти на версию ${VERSION}. Настройки, виджеты и ссылки для OBS сохранятся.$\r$\n$\r$\nПеред обновлением закройте Overlay Studio через значок в трее."
      ${If} $studioAction == "repair"
        StrCpy $studioHeading "Повторная установка Overlay Studio"
        StrCpy $studioButton "Переустановить"
        StrCpy $studioBody "Версия ${VERSION} уже установлена. Вы можете заново установить файлы приложения. Настройки и виджеты сохранятся."
        StrCpy $studioProgress "Восстановление файлов приложения…"
        StrCpy $studioDone "Overlay Studio переустановлена"
      ${ElseIf} $studioAction == "older"
        StrCpy $studioHeading "Установлена более новая версия"
        StrCpy $studioButton "Откатить"
        StrCpy $studioBody "Этот установщик содержит более старую версию. Нажмите «Отмена», чтобы оставить текущую версию. При откате часть настроек может стать недоступна."
        StrCpy $studioProgress "Установка предыдущей версии…"
        StrCpy $studioDone "Предыдущая версия установлена"
      ${EndIf}
      SendMessage $mui.DirectoryPage.DirectoryBox ${WM_SETTEXT} 0 "STR:Папка приложения"
    ${Else}
      StrCpy $studioHeading "Update Overlay Studio"
      StrCpy $studioButton "Update"
      StrCpy $studioProgress "Updating application files…"
      StrCpy $studioDone "Overlay Studio updated"
      StrCpy $studioBody "Choose Update to switch to version ${VERSION}. Your settings, widgets and OBS links will be kept.$\r$\n$\r$\nQuit Overlay Studio from the system tray before updating."
      ${If} $studioAction == "repair"
        StrCpy $studioHeading "Reinstall Overlay Studio"
        StrCpy $studioButton "Reinstall"
        StrCpy $studioBody "Version ${VERSION} is already installed. You can reinstall the application files and keep your settings and widgets."
        StrCpy $studioProgress "Restoring application files…"
        StrCpy $studioDone "Overlay Studio reinstalled"
      ${ElseIf} $studioAction == "older"
        StrCpy $studioHeading "A newer version is installed"
        StrCpy $studioButton "Downgrade"
        StrCpy $studioBody "This installer contains an older version. Choose Cancel to keep your current version. Some settings may be unavailable after a downgrade."
        StrCpy $studioProgress "Installing an earlier version…"
        StrCpy $studioDone "Earlier version installed"
      ${EndIf}
      SendMessage $mui.DirectoryPage.DirectoryBox ${WM_SETTEXT} 0 "STR:Application folder"
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$studioHeading" "Overlay Studio    $studioVersion   →   ${VERSION}"
    SendMessage $HWNDPARENT ${WM_SETTEXT} 0 "STR:$studioHeading"
    SendMessage $mui.DirectoryPage.Text ${WM_SETTEXT} 0 "STR:$studioBody"
    SendMessage $mui.DirectoryPage.Directory ${EM_SETREADONLY} 1 0
    ShowWindow $mui.DirectoryPage.BrowseButton ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$studioButton"
    ${If} $hasPerUserInstallation != $hasPerMachineInstallation
      GetDlgItem $0 $HWNDPARENT 3
      EnableWindow $0 0
    ${EndIf}
  FunctionEnd

  Function StudioTarget
    ${If} $studioAction == "install"
      ${GetFileName} "$INSTDIR" $0
      ${If} $0 != "${APP_FILENAME}"
        StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
      ${EndIf}
    ${Else}
      StrCpy $INSTDIR $studioPath
    ${EndIf}
  FunctionEnd
  Function StudioProgressShow
    ${If} $studioProgress != ""
      !insertmacro MUI_HEADER_TEXT "$studioHeading" "$studioProgress"
    ${EndIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_PRE StudioTarget
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW StudioProgressShow
!macroend

!macro customFinishPage
  Function StartApp
    StrCpy $1 ""
    ${If} ${isUpdated}
    ${OrIf} $studioAction == "update"
      StrCpy $1 "--updated"
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW StudioFinish
  !insertmacro MUI_PAGE_FINISH
  Function StudioFinish
    ${If} $studioDone != ""
    ${AndIfNot} ${RebootFlag}
      SendMessage $mui.FinishPage.Title ${WM_SETTEXT} 0 "STR:$studioDone"
      ${If} $LANGUAGE == 1049
        SendMessage $mui.FinishPage.Text ${WM_SETTEXT} 0 "STR:Версия ${VERSION} готова к работе. Нажмите «Готово», чтобы закрыть это окно."
      ${Else}
        SendMessage $mui.FinishPage.Text ${WM_SETTEXT} 0 "STR:Version ${VERSION} is ready. Click Finish to close this window."
      ${EndIf}
    ${EndIf}
  FunctionEnd
!macroend
!endif
