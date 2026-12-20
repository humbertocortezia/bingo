@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Bingo LAN

if not exist "dist\index.html" (
  echo Compilando o Bingo LAN pela primeira vez...
  call npm install
  if errorlevel 1 goto erro
  call npm run build
  if errorlevel 1 goto erro
)

node server\index.js --open
pause
goto :eof

:erro
echo.
echo Nao foi possivel preparar o Bingo LAN. Verifique se o Node.js esta instalado.
pause
