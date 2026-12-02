@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Publicando el Manual TITANS Veterinaria. No cierres esta ventana...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publicar.ps1"
echo.
echo Terminado. Ya puedes cerrar esta ventana.
timeout /t 600
