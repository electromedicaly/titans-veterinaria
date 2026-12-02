@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Escribe la clave que quieras para el PANEL DE CONTROL (/panel) y pulsa Intro.
echo (No se vera mientras escribes.)
echo.
call npx --yes wrangler@4 secret put ADMIN
echo.
echo Listo. Ya puedes cerrar esta ventana.
pause
