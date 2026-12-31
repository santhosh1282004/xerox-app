#!/bin/bash
echo "Starting Bill Pay Local Server..."

if [ -f "./.venv/bin/python" ]; then
    PYTHON_EXEC="./.venv/bin/python"
else
    PYTHON_EXEC="python3"
fi

$PYTHON_EXEC app.py
