@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запуск Twitch VOD Studio...
call npm start
