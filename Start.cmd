@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || goto fail
)
if not exist ".venv\installed" (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto fail
  echo installed>".venv\installed"
)
if not exist "dist\index.html" (
  call npm ci || goto fail
  call npm run build || goto fail
)
echo Open http://127.0.0.1:8000 once the server is ready. Press Ctrl+C to quit.
".venv\Scripts\python.exe" -m uvicorn server:app --host 127.0.0.1 --port 8000 --no-access-log
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Python 3.12 and the README. For a source-only checkout install Node 24 as well.
pause
exit /b 1
