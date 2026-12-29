@echo off
pushd "%~dp0"
setlocal EnableDelayedExpansion
chcp 65001 >nul
title JARVIS HUD - Taktik Asistan ve Mobil Kumanda Sunucusu

echo ========================================================================
echo   J.A.R.V.I.S. HOLOGRAFIK HUD VE MOBIL KUMANDA SISTEMI BASLATILIYOR
echo ========================================================================
echo.

:: 1) Proje dosya butunlugu kontrolu (.venv olusturmadan once)
if not exist "%~dp0backend\main.py" goto :MISSING_FILES
if not exist "%~dp0frontend\hud\index.html" goto :MISSING_FILES

:: 2) Python kontrolu
where python >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [HATA] Python bulunamadi!
    echo Lutfen Python 3.11 veya uzeri bir surumu yukleyin ve
    echo kurulum sirasinda "Add Python to PATH" secenegini isaretleyin.
    echo Indirme adresi: https://www.python.org/downloads/
    echo.
    endlocal
    popd >nul 2>nul
    pause
    exit /b 1
)

:: 3) Sanal ortam (.venv) kontrolu ve olusturma
if not exist ".venv\Scripts\python.exe" (
    echo [KURULUM] Sanal ortam ^(.venv^) bulunamadi, olusturuluyor...
    python -m venv .venv
    if !ERRORLEVEL! neq 0 (
        echo [UYARI] .venv olusturulamadi, sistem Python ortami kullanilacak.
        set "PY_EXE=python"
    ) else (
        set "PY_EXE=.venv\Scripts\python.exe"
    )
) else (
    set "PY_EXE=.venv\Scripts\python.exe"
)

:: 4) Gerekli paketlerin kontrolu ve eksikse kurulumu
"%PY_EXE%" -c "import fastapi, uvicorn, websockets, feedparser, edge_tts, httpx, dotenv, speech_recognition, multipart" >nul 2>nul
if %ERRORLEVEL% neq 0 (
    "%PY_EXE%" -m pip install --upgrade pip >nul 2>nul
    if exist "%~dp0requirements.txt" (
        echo [KURULUM] Gerekli Python kutuphaneleri yukleniyor ^(requirements.txt^)...
        "%PY_EXE%" -m pip install -r "%~dp0requirements.txt"
    ) else if exist "%~dp0requirements.txt.txt" (
        echo [KURULUM] Gerekli Python kutuphaneleri yukleniyor ^(requirements.txt.txt^)...
        "%PY_EXE%" -m pip install -r "%~dp0requirements.txt.txt"
    ) else (
        echo [UYARI] requirements.txt bulunamadi, temel paketler dogrudan kuruluyor...
        "%PY_EXE%" -m pip install fastapi "uvicorn[standard]" websockets python-dotenv feedparser edge-tts httpx pydantic SpeechRecognition python-multipart
    )
    if !ERRORLEVEL! neq 0 (
        echo.
        echo [HATA] Paket kurulumu sirasinda bir sorun olustu.
        echo Internet baglantinizi kontrol edip tekrar deneyin.
        endlocal
        popd >nul 2>nul
        pause
        exit /b 1
    )
    echo [TAMAM] Tum bagimliliklar basariyla kuruldu.
    echo.
)

:: 5) Yerel Wi-Fi / LAN IPv4 adresini Python uzerinden guvenilir sekilde tespit et
set "LOCAL_IP=127.0.0.1"
for /f "usebackq tokens=*" %%I in (`"%PY_EXE%" -c "import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.settimeout(0.5); s.connect(('8.8.8.8', 80)); print(s.getsockname()[0]); s.close()" 2^>nul`) do (
    set "LOCAL_IP=%%I"
)

if "%LOCAL_IP%"=="127.0.0.1" (
    for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /R /C:"IPv4"') do (
        for /f "tokens=1" %%B in ("%%A") do (
            if not "%%B"=="127.0.0.1" set "LOCAL_IP=%%B"
        )
    )
)

echo ------------------------------------------------------------------------
echo   BAGLANTI ADRESLERI ^(Ayni Wi-Fi Agindaki Cihazlar Icin^)
echo ------------------------------------------------------------------------
echo   PC Ana Ekran ^(HUD^): http://localhost:8000/hud
echo   Telefon Kumanda:    http://%LOCAL_IP%:8000/remote
echo ------------------------------------------------------------------------
echo   Ipucu: Telefondan baglanamazsaniz Windows Guvenlik Duvari'nda
echo   8000 portuna izin verin ^(README.md icindeki netsh komutuna bakiniz^).
echo   Durdurmak icin bu pencerede CTRL+C tuslarina basin.
echo ========================================================================
echo.

:: 6) FastAPI / Uvicorn sunucusunu tum ag arayuzlerinde baslat
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" http://localhost:8000/hud"
"%PY_EXE%" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000

set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
    echo.
    echo [HATA] Sunucu beklenmedik sekilde kapandi.
    pause
)
endlocal & popd >nul 2>nul & exit /b %EXIT_CODE%

:MISSING_FILES
echo ========================================================================
echo [HATA] Proje dosyalari (backend\main.py ve frontend\) bu klasorde bulunamadi!
echo ------------------------------------------------------------------------
echo Muhtemel nedenler:
echo   1) Sadece tek basina run.bat dosyasini indirdiniz (tum jarvis-hud.zip klasorunu indirmelisiniz).
echo   2) ZIP dosyasinin icine girip "Tumunu Ayikla (Extract All)" yapmadan dogrudan ZIP icinden cift tikladiniz.
echo.
echo Cozum: jarvis-hud.zip dosyasini sag tik -^> "Tumunu Ayikla" ile bir klasore cikartin ve klasor icindeki run.bat dosyasini calistirin.
echo ========================================================================
echo.
endlocal & popd >nul 2>nul
pause
exit /b 1
