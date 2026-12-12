@echo off
title 白露未晞 Past-yet - 前台本地 HTTP 服务
echo [白露未晞 Past-yet / 前台本地 HTTP 服务] 正在启动；地址：http://127.0.0.1:8778/index.html
rem Serve this folder without caching, then open http://127.0.0.1:8778/index.html
setlocal
set "LM_OPEN_BROWSER=1"
node "%~dp0tools\serve.mjs"
