@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
echo ============================================
echo  CasaCompras - Servidor de sincronizacao
echo  (apenas na rede local)
echo ============================================
echo.

set "IP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
    if not defined IP set "IP=%%a"
)
set "IP=!IP: =!"

if defined IP (
    echo URL para configurar no app: http://!IP!:3000
) else (
    echo Nao foi possivel detectar o IP. Use o IP desta maquina na rede.
)
echo.
echo Pressione Ctrl+C para encerrar o servidor.
echo.

python "%~dp0server\server.py" --host 0.0.0.0 --port 3000
pause
