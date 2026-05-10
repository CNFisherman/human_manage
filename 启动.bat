@echo off
chcp 65001 >nul
title 人事考勤管理系统

setlocal enabledelayedexpansion

set "ACTION=start"
if not "%1"=="" set "ACTION=%1"

:: 转换为小写
echo %ACTION% | findstr /i "^-r$ ^--restart$" >nul && set "ACTION=restart"
echo %ACTION% | findstr /i "^-f$ ^--force$" >nul && set "ACTION=force"
echo %ACTION% | findstr /i "^-s$ ^--stop$" >nul && set "ACTION=stop"

:: 获取脚本所在目录
set "SCRIPT_DIR=%~dp0"
set "NODE_EXE=%SCRIPT_DIR%nodejs\node.exe"
set "INDEX_JS=%SCRIPT_DIR%index.js"

:: ==========================================
echo.
echo  ==========================================
echo    人事考勤管理系统
echo  ==========================================
echo.

:: ============ 停止服务 ============
if "%ACTION%"=="stop" goto do_stop
if "%ACTION%"=="restart" goto do_stop
if "%ACTION%"=="force" goto do_force_stop

:do_stop
echo [停止] 正在停止考勤系统进程...
taskkill /FI "WINDOWTITLE eq *hr-attendance*" /F >nul 2>&1
taskkill /FI "IMAGENAME eq node.exe" /FI "WINDOWTITLE eq *考勤*" /F >nul 2>&1
echo        完成
echo.
if "%ACTION%"=="stop" goto end

:do_force_stop
echo [强制] 终止所有node进程...
taskkill /F /IM node.exe >nul 2>&1
echo        完成
echo.
if "%ACTION%"=="force" goto do_start

:: ============ 启动服务 ============
:do_start
echo [启动] 正在启动服务...

:: 检查端口是否已被占用
netstat -ano | findstr ":3000" | findstr "LISTENING" >nul
if !errorlevel! equ 0 (
    echo.
    echo [提示] 服务已在运行！
    echo.
    echo 访问地址:
    echo   主系统:   http://localhost:3000
    echo   考勤汇总: http://localhost:3000/summary.html
    echo.
    timeout /t 3 /nobreak >nul
    start http://localhost:3000/summary.html
    goto end
)

:: 检查依赖
if not exist "%SCRIPT_DIR%node_modules" (
    echo [安装] 正在安装依赖...
    call npm install --silent
)

:: 打开浏览器
start http://localhost:3000/summary.html

:: 启动服务
cd /d "%SCRIPT_DIR%"
start "hr-attendance" "%NODE_EXE%" "%INDEX_JS%"

echo.
echo ==========================================
echo   服务已启动！
echo ==========================================
echo.
echo 访问地址:
echo   主系统:   http://localhost:3000
echo   考勤汇总: http://localhost:3000/summary.html
echo.

:end
endlocal
