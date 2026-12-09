$pgBin = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin" -Directory | Select-Object -Last 1 -ExpandProperty FullName
& "$pgBin\pg_ctl.exe" -D "C:\rk\tms-platform\.pgdata" -l "C:\rk\tms-platform\.pgdata\postgres.log" start
