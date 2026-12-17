@echo off
setlocal
cd /d "%~dp0.."
if "%GO%"=="" set GO=go
%GO% build -trimpath -ldflags="-s -w" -o xfm-desktop.exe .
if errorlevel 1 exit /b 1
echo Built: %CD%\xfm-desktop.exe
