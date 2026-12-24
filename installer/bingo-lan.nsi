; Instalador do Bingo LAN (NSIS 3, Unicode). Gerado por scripts/build-win.mjs:
;   makensis -INPUTCHARSET UTF8 -DVERSION=1.0.0 -DAPP_DIR=release/BingoLAN -DOUT_DIR=release installer/bingo-lan.nsi
; Instala em Arquivos de Programas, cria atalhos, libera o BingoLAN.exe no Firewall do
; Windows (redes privadas/domínio; públicas é opcional) e registra o desinstalador.

Unicode true
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef APP_DIR
  !error "Defina APP_DIR (pasta com BingoLAN.exe e dist/)"
!endif
!ifndef OUT_DIR
  !define OUT_DIR "."
!endif

!define APP_NAME "Bingo LAN"
!define APP_EXE "BingoLAN.exe"
!define FW_RULE "Bingo LAN"
!define FW_RULE_PUBLIC "Bingo LAN (redes públicas)"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BingoLAN"

!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"

Name "${APP_NAME}"
OutFile "${OUT_DIR}/BingoLAN-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\${APP_NAME}"
InstallDirRegKey HKLM "${UNINSTALL_KEY}" "InstallLocation"
RequestExecutionLevel admin
BrandingText "${APP_NAME} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1046 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do ${APP_NAME}"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "${APP_NAME}"

!define MUI_ICON "${APP_DIR}\bingo-lan.ico"
!define MUI_UNICON "${APP_DIR}\bingo-lan.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC

!define MUI_WELCOMEPAGE_TITLE "Instalar o ${APP_NAME}"
!define MUI_WELCOMEPAGE_TEXT "O ${APP_NAME} roda o bingo neste computador e os participantes entram pelo celular, na mesma rede Wi-Fi.$\r$\n$\r$\nO instalador também libera o ${APP_NAME} no Firewall do Windows para que os celulares consigam se conectar.$\r$\n$\r$\nClique em Avançar para continuar."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "${APP_NAME} instalado"
!define MUI_FINISHPAGE_TEXT "Use o atalho ${APP_NAME} no menu Iniciar ou na área de trabalho. Uma janela preta mostra os endereços e o navegador abre o painel. Deixe essa janela aberta durante o bingo.$\r$\n$\r$\nSe os celulares não conectarem, confira se o computador e os celulares estão no mesmo Wi-Fi e se a rede está como Privada (Configurações > Rede e Internet)."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o ${APP_NAME} agora"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "PortugueseBR"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "O ${APP_NAME} precisa do Windows 64 bits."
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext all
FunctionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext all
FunctionEnd

; Abre sem privilégio de administrador (via Explorer), como o usuário normal.
Function LaunchApp
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${APP_EXE}"'
FunctionEnd

Section "${APP_NAME} (obrigatório)" SecApp
  SectionIn RO

  ; Fecha uma instância aberta para conseguir substituir o executável.
  nsExec::Exec 'taskkill /f /im "${APP_EXE}"'
  Pop $0
  Sleep 500

  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\dist"
  File "${APP_DIR}\${APP_EXE}"
  File "${APP_DIR}\bingo-lan.ico"
  File /r "${APP_DIR}\dist"

  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  CreateShortCut "$SMPROGRAMS\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0 SW_SHOWNORMAL "" "Abrir o ${APP_NAME}"

  ; Firewall: libera o programa (qualquer porta, pois o servidor tenta 3000, 3001...).
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${FW_RULE}"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${FW_RULE_PUBLIC}"'
  Pop $0
  DetailPrint "Liberando o ${APP_NAME} no Firewall do Windows (redes privadas e de domínio)..."
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="${FW_RULE}" dir=in action=allow program="$INSTDIR\${APP_EXE}" enable=yes profile=private,domain description="Permite que os celulares da rede local acessem o Bingo LAN."'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION "Não foi possível criar a regra do Firewall (código $0). Na primeira abertura, permita o acesso em Redes privadas quando o Windows perguntar."
  ${EndIf}

  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "Publisher" "${APP_NAME}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Atalho na área de trabalho" SecDesktop
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0 SW_SHOWNORMAL "" "Abrir o ${APP_NAME}"
SectionEnd

Section /o "Liberar também em redes públicas" SecPublic
  DetailPrint "Liberando o ${APP_NAME} também em redes públicas..."
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="${FW_RULE_PUBLIC}" dir=in action=allow program="$INSTDIR\${APP_EXE}" enable=yes profile=public description="Permite o Bingo LAN quando o Wi-Fi está marcado como rede pública."'
  Pop $0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "Programa do ${APP_NAME}, atalho no menu Iniciar e liberação no Firewall para redes privadas."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Cria o atalho ${APP_NAME} na área de trabalho."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecPublic} "Use só se o seu Wi-Fi estiver como rede pública e você não quiser mudá-lo para privada. Em redes públicas (café, hotel) outras pessoas poderiam acessar o bingo."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  nsExec::Exec 'taskkill /f /im "${APP_EXE}"'
  Pop $0
  Sleep 500

  nsExec::Exec 'netsh advfirewall firewall delete rule name="${FW_RULE}"'
  Pop $0
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${FW_RULE_PUBLIC}"'
  Pop $0

  Delete "$SMPROGRAMS\${APP_NAME}.lnk"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\bingo-lan.ico"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir /r "$INSTDIR\dist"
  RMDir "$INSTDIR"

  DeleteRegKey HKLM "${UNINSTALL_KEY}"
  ; Jogos e histórico ficam em %LOCALAPPDATA%\BingoLAN e são preservados.
SectionEnd
