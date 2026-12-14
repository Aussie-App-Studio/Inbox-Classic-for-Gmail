@echo off
start "" "C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe" --remote-debugging-port=9222 --user-data-dir="%~dp0.dev-profile" --disable-extensions-except="%~dp0dist" --load-extension="%~dp0dist" --no-first-run --no-default-browser-check "https://mail.google.com/mail/u/0/#inbox"
