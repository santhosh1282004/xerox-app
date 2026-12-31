@echo off
title Bill Pay - Shop Manager
echo Starting Bill Pay Local Server...

:: Check if virtualenv exists
if exist .venv\Scripts\python.exe (
    set PYTHON_EXEC=.venv\Scripts\python.exe
) else (
    set PYTHON_EXEC=python
)

:: Launch browser after 2 seconds in background
start "" timeout /t 2 /nobreak >nul & start http://127.0.0.1:5007

:: Start Flask server
%PYTHON_EXEC% app.py
pause
