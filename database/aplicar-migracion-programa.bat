@echo off
cd /d "C:\Program Files\MySQL\MySQL Server 8.4\bin"
mysql.exe -u root -p app_asistencia < "C:\Users\elsen\.codex\.chatgpt-projects\g-p-6b18c79f9bfc8191ad94b8165a661107\database\migrate-program-and-topics.sql"
echo.
echo Si no aparecio un error, la migracion del programa y los temas termino correctamente.
pause
