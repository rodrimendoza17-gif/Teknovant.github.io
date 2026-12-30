@echo off
setlocal
title Empaquetador Teknovant Labs (.EXE + .MSI para Windows)
cd /d "%~dp0.."
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] No se pudo acceder a la carpeta del proyecto.
  echo Mueve la carpeta a una ruta corta como C:\Teknovant y vuelve a intentarlo.
  pause
  exit /b 1
)

echo ============================================================
echo   TEKNOVANT LABS - EMPAQUETADOR WINDOWS (.EXE / .MSI)
echo ============================================================
echo Carpeta: %CD%
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Necesitas Node.js v22+ instalado para compilar el programa.
  echo Descargalo desde https://nodejs.org/
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo Node.js: %%v
echo.

REM Verificar permisos de escritura en la carpeta antes de empezar
echo prueba>".teknovant_write_test.tmp" 2>nul
if exist ".teknovant_write_test.tmp" (
  del /f /q ".teknovant_write_test.tmp" >nul 2>&1
) else (
  echo [AVISO] Windows bloqueo la escritura en esta carpeta:
  echo   %CD%
  echo Sugerencia: copia el proyecto a C:\Teknovant (fuera de Escritorio/OneDrive)
  echo o ejecuta este archivo con clic derecho -^> "Ejecutar como administrador".
  echo.
)

if exist ".env" attrib -r ".env" >nul 2>&1
if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul 2>&1
  ) else (
    type nul > ".env" 2>nul
  )
)

powershell -NoProfile -Command "try { if (Test-Path '.env' -PathType Container) { Remove-Item '.env' -Recurse -Force -ErrorAction SilentlyContinue }; $raw = Get-Content -Path '.env' -Raw -ErrorAction SilentlyContinue; if ($raw -match '(GEMINI_API_KEY|GROQ_API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|ANTHROPIC_API_KEY|DEEPSEEK_API_KEY|CUSTOM_AI_BASE_URL)\s*=\s*[\x22\x27]?[^\s\x22\x27]{6,}[\x22\x27]?') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %ERRORLEVEL% EQU 0 goto after_ai_prompt

call "windows\Configurar-API-IA.bat" --no-pause

:after_ai_prompt
echo.
echo [1/4] Instalando dependencias del taller...
call npm install --no-audit --no-fund
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Fallo npm install ^(codigo %ERRORLEVEL%^).
  pause
  exit /b 1
)

echo.
echo [2/4] Instalando herramientas Electron para generar .EXE y .MSI...
call npm install --no-save --no-audit --no-fund electron electron-builder
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] No se pudo instalar electron / electron-builder ^(codigo %ERRORLEVEL%^).
  pause
  exit /b 1
)

echo.
echo [3/4] Compilando interfaz web y servidor interno...
echo   -^> Paso 3a: Compilando interfaz web con Vite...
if exist "node_modules\vite\bin\vite.js" (
  node "node_modules\vite\bin\vite.js" build
) else (
  call npm run build
)
set "STEP_ERR=%ERRORLEVEL%"
if %STEP_ERR% NEQ 0 (
  echo [ERROR] Fallo la compilacion de la interfaz web ^(codigo %STEP_ERR%^).
  pause
  exit /b %STEP_ERR%
)

echo   -^> Paso 3b: Compilando servidor interno...
if exist "scripts\build-server.mjs" (
  node "scripts\build-server.mjs"
) else (
  echo [AVISO] No se encontro scripts\build-server.mjs, usando npm run build:server...
  call npm run build:server
)
set "STEP_ERR=%ERRORLEVEL%"
if %STEP_ERR% NEQ 0 (
  echo [ERROR] Fallo la compilacion del servidor interno ^(codigo %STEP_ERR%^).
  echo Si ves un codigo como 3221225477 o -1073741819, mueve la carpeta a C:\Teknovant
  echo y agrega una excepcion en tu antivirus o usa Node.js 22 LTS.
  pause
  exit /b %STEP_ERR%
)

if not exist "dist-server\server.mjs" (
  echo [ERROR] No se genero dist-server\server.mjs.
  pause
  exit /b 1
)

echo.
echo [4/4] Generando .EXE Instalador, .EXE Portable y .MSI en release\ ...
echo Nota: el paquete .MSI puede tardar varios minutos mientras WiX empaqueta node_modules.
if exist "node_modules\electron-builder\cli.js" (
  node "node_modules\electron-builder\cli.js" --win nsis portable msi --x64 --config electron-builder.yml
) else (
  call npx electron-builder --win nsis portable msi --x64 --config electron-builder.yml
)
set "STEP_ERR=%ERRORLEVEL%"
if %STEP_ERR% NEQ 0 (
  echo [ERROR] Fallo electron-builder ^(codigo %STEP_ERR%^).
  pause
  exit /b %STEP_ERR%
)

if exist ".env" copy /y ".env" "release\.env" >nul 2>&1

echo.
echo ============================================================
echo  LISTO! Tus instaladores estan en la carpeta release\:
echo   - Teknovant Labs Taller Setup 1.0.0.exe [Instalador]
echo   - Teknovant-Labs-Taller-Portable.exe     [1 solo archivo]
echo   - Teknovant Labs Taller 1.0.0.msi        [Instalador MSI]
echo ============================================================
if exist "release" start "" "release"
pause
