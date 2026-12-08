@echo off
chcp 65001 >nul
title GTA 6 Map LAN Preview
cd /d "%~dp0"
node "%~dp0lan_server.js"
if errorlevel 1 (
  echo.
  echo Node failed, trying Python...
  python -m http.server 8088 --bind 0.0.0.0
)
pause