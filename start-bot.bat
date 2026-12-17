@echo off
chcp 65001 >nul
title SviyRytm Bot + Web Server (24/7 Watchdog)
cd /d "%~dp0"

:loop
echo [%date% %time%] Запуск сервера та Telegram-бота СвійРитм...
node bot\server.js
echo [%date% %time%] Процес зупинився (код %errorlevel%). Перезапуск через 3 секунди...
timeout /t 3 /nobreak >nul
goto loop
