@echo off
rem Builds the C++ core of every solver folder. Needs Visual Studio 2022 (any edition) with the C++ tools.
setlocal
set "VC="
for %%R in ("%ProgramFiles%" "%ProgramFiles(x86)%") do for %%E in (BuildTools Community Professional Enterprise) do if exist "%%~R\Microsoft Visual Studio\2022\%%E\VC\Auxiliary\Build\vcvars64.bat" set "VC=%%~R\Microsoft Visual Studio\2022\%%E\VC\Auxiliary\Build\vcvars64.bat"
if not defined VC echo Visual Studio 2022 C++ tools not found & exit /b 1
call "%VC%" >nul
for %%D in (solver phase3_wip\a_operators phase3_wip\b_islands phase3_wip\c_major) do (
  pushd "%~dp0%%D\core"
  cl /nologo /std:c++20 /O2 /Ob3 /arch:AVX2 /fp:fast /EHsc /DNOMINMAX nest.cpp /Fe:nest.exe /Fo:nest.obj || exit /b 1
  popd
)
echo OK
