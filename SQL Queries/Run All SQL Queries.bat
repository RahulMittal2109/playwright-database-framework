@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Run All SQL Queries.ps1"
if errorlevel 1 echo The batch run failed. Check the message above.
pause
