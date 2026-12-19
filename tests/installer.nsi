; Exercise the production decision using temporary files only. No installation
; or registry changes are made by this test program.
Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "Overlay Studio installer checks"
OutFile "..\dist\installer-test.exe"
!include "LogicLib.nsh"
!include "..\build\installer.nsh"
!define VERSION "1.10.0"
!define APP_EXECUTABLE_FILENAME "Overlay Studio.exe"
!define UNINSTALL_FILENAME "Uninstall Overlay Studio.exe"
Var studioVersion
Var studioPath
Var studioAction

Function classify
  !insertmacro studioClassify
FunctionEnd

!macro expect version action code
  StrCpy $studioVersion "${version}"
  Call classify
  ${If} $studioAction != "${action}"
    SetErrorLevel ${code}
    Quit
  ${EndIf}
!macroend

Section
  InitPluginsDir
  StrCpy $INSTDIR "$PLUGINSDIR"
  StrCpy $studioPath "$PLUGINSDIR"
  !insertmacro expect "" install 10
  !insertmacro expect "1.3.1" install 11
  FileOpen $1 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" w
  FileWrite $1 "test"
  FileClose $1
  !insertmacro expect "1.3.1" install 12
  FileOpen $1 "$INSTDIR\${UNINSTALL_FILENAME}" w
  FileWrite $1 "test"
  FileClose $1
  !insertmacro expect "" install 13
  !insertmacro expect "1.3.1" update 14
  !insertmacro expect "1.9.9" update 15
  !insertmacro expect "1.10.0" repair 16
  !insertmacro expect "1.10.1" older 17
  StrCpy $INSTDIR "$PLUGINSDIR\other"
  !insertmacro expect "1.3.1" install 18
  SetErrorLevel 0
SectionEnd
