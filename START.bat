@echo off
title LAI XE - driving simulator (keep this window open)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if errorlevel 1 pause
