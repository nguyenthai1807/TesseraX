@echo off
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0core"
cl /nologo /std:c++20 /O2 /Ob3 /arch:AVX2 /fp:fast /EHsc /DNOMINMAX nest.cpp /Fe:nest.exe /Fo:nest.obj
