@echo off
setlocal
cd /d "%~dp0.."
if "%WAILS%"=="" set WAILS=wails
%WAILS% build -o xfm-desktop.exe
if errorlevel 1 exit /b 1
echo Built: %CD%\xfm-desktop.exe
