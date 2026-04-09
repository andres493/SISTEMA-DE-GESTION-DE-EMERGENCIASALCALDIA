@echo off
echo ========================================
echo   SISTEMA DE GESTION DE EMERGENCIAS
echo        BOMBEROS COLOMBIA
echo ========================================
echo.

echo Verificando Node.js...
node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js no esta instalado.
    echo Descargue Node.js desde: https://nodejs.org
    pause
    exit /b 1
)

echo Verificando npm...
npm --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: npm no esta disponible.
    pause
    exit /b 1
)

echo.
echo Instalando dependencias...
npm install

if errorlevel 1 (
    echo ERROR: Fallo al instalar dependencias.
    pause
    exit /b 1
)

echo.
echo ========================================
echo    CONFIGURACION COMPLETADA
echo ========================================
echo.
echo Usuario administrador por defecto:
echo Email: admin@bomberoscolombia.com
echo Contrasena: admin123
echo.
echo ========================================
echo.

echo Iniciando servidor...
echo Acceda a: http://localhost:3000
echo.
echo Presione Ctrl+C para detener el servidor
echo.

npm start