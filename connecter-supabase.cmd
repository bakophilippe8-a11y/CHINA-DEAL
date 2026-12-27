@echo off
cd /d "%~dp0"
call npm run connect:supabase
if errorlevel 1 (
  echo Connexion non configuree. Consultez docs\SUPABASE.md.
) else (
  echo Connexion verifiee. Vous pouvez maintenant lancer npm run serve.
)
pause
