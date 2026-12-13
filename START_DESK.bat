@echo off
cd /d "%~dp0"
python start_desk.py %*
if errorlevel 1 pause
