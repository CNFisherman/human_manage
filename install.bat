@echo off
chcp 65001 >nul
echo ================================
echo   安装依赖中...
echo ================================
call npm install --production
echo.
echo 安装完成！请修改 .env 文件后运行 start.bat
pause
