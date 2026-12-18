# Waypoint

**A calm desktop checklist for what you are working on.**

One Now item with a timer, sub-steps and notes. A "where I left off" note every time
you switch. A Waiting list for things blocked on someone else, with suggestions for
what to do while you wait. A small always-on-top widget.

Your list stays on your PC. Waypoint has no account, no server, no telemetry and makes
no network calls.

## Install

Download `Waypoint-Setup.exe` from the [latest release](../../releases/latest) and run it.
It installs for the current user, no admin needed. Running a newer installer upgrades
in place and keeps your list.

Each release also has `latest.json` (version, download URL, SHA256, signing
certificate thumbprint) for scripted installs, and the public signing certificate
(`Waypoint-CodeSigning.cer`). The certificate is self-signed, so Windows SmartScreen
may warn on first run.

Silent install: `Waypoint-Setup.exe /S`

## Build from source

Needs Node.js, Rust and the Tauri 2 prerequisites for Windows.

```powershell
npm ci
npm run verify          # format, lint, type check, tests, build
npm run waypoint:dev    # run it
npm run waypoint:release
```

## Updates

This repository is a public copy of a private working repository. It is refreshed
when a new version is released.
