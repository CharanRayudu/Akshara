$env:Path="C:\msys64\ucrt64\bin;$env:Path"
$src='libpagemaker-0.0.5'
$files=(Get-ChildItem "$src/src/lib/*.cpp").FullName
g++.exe -std=c++17 -Iucrt64/include "-Iucrt64/include/librevenge-0.0" "-I$src/inc" "-I$src/src/lib" $files "$src/src/conv/svg/pmd2svg.cpp" -Lucrt64/lib "-lrevenge-stream-0.0" "-lrevenge-0.0" "-lrevenge-generators-0.0" -s -o ucrt64/bin/pmd2svg.exe
Get-ChildItem ucrt64/bin/*.dll | ForEach-Object {objdump.exe -p $_.FullName | Select-String 'DLL Name' | Where-Object Line -NotMatch 'api-ms'} | Sort-Object Line -Unique

