!macro customInstall
  IfSilent happy_casino_server_done
  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\server-setup\Install-Server.ps1"' $0
  StrCmp $0 "0" happy_casino_server_done
  MessageBox MB_ICONEXCLAMATION|MB_OK "La aplicación se copió. La preparación del servidor quedó pendiente. Ejecuta nuevamente el instalador para continuar."
happy_casino_server_done:
!macroend
