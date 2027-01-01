@echo off
title Bill Pay - Shop Manager
echo Starting Bill Pay Local Server...

:: Pick the best available Python interpreter on Windows
if exist .venv-win\Scripts\python.exe (
    set "PYTHON_EXEC=.venv-win\Scripts\python.exe"
) else if exist .venv\Scripts\python.exe (
    set "PYTHON_EXEC=.venv\Scripts\python.exe"
) else (
    where py >nul 2>nul
    if %errorlevel%==0 (
        set "PYTHON_EXEC=py -3.12"
    ) else (
        set "PYTHON_EXEC=python"
    )
)

:: Launch browser after 2 seconds in background
start "" timeout /t 2 /nobreak >nul & start http://127.0.0.1:5007

:: Start Flask server
%PYTHON_EXEC% app.py
pause
