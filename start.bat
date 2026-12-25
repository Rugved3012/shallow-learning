@echo off
rem Fills the pond on this computer and opens it in the browser. Needs only Node.js. Close this window to stop.
cd /d "%~dp0web"
where npm >nul 2>nul || (echo Node.js is missing. Get it from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist node_modules (echo Fetching the building tools. This happens once. & call npm ci || (echo The download stopped. Check the internet connection and run this again. & pause & exit /b 1))
call npm run build || (echo The page could not be built. & pause & exit /b 1)
call npm run preview -- --open
pause
