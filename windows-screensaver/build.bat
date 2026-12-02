@echo off
chcp 65001 >nul
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
"%CSC%" /nologo /target:winexe /out:OLV-Monitor.scr /r:System.Windows.Forms.dll /r:System.Management.dll OLVMonitor.cs
if errorlevel 1 (echo فشل البناء & pause & exit /b 1)
echo تمام: انبنى الملف OLV-Monitor.scr
echo اضغط عليه يمين ثم "تثبيت" (Install)
pause
