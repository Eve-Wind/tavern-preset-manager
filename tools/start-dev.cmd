@echo off
cd /d "%~dp0"
"C:\Users\feng\AppData\Local\Programs\node-v26.15.1\node.exe" tools\start-dev.mjs
echo.
echo Run "node src\preset-manager\tools\doctor.mjs" to verify the dev chain.
pause
