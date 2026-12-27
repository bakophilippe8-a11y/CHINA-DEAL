@echo off
cd /d "%~dp0"
if "%CHINA_DEAL_SUPABASE_PROJECT%"=="" (
  echo Definir CHINA_DEAL_SUPABASE_PROJECT avant de lancer la configuration.
  echo Consultez docs\SUPABASE.md.
  pause
  exit /b 1
)
if "%CHINA_DEAL_SUPABASE_HOST%"=="" (
  echo Definir CHINA_DEAL_SUPABASE_HOST avant de lancer la configuration.
  echo Consultez docs\SUPABASE.md.
  pause
  exit /b 1
)
call npm run connect:supabase
if errorlevel 1 (
  echo Connexion non configuree. Consultez docs\SUPABASE.md.
) else (
  echo Connexion verifiee. Vous pouvez maintenant lancer npm run serve.
)
pause
