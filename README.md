# Jarvis System

## AI BOX

[Open Ava](https://jupiter-voice-studio.vercel.app/) · [Resume on Jupiter](AI-Studio/docs/jupiter-handoff.md) · [Laptop controls](AI-Studio/docs/laptop-handoff.md) · [Task log](AI-Studio/docs/tasklog.md)

The [frameless Electron app](AI-Studio/electron/README.md) stays on the laptop. Jupiter runs the existing connector. The [Samsung tablet](AI-Studio/android/README.md) and [native Roku channel](AI-Studio/roku/README.md) can show different views simultaneously.

To continue in a new session on the tower, use this prompt.

> Resume AI BOX on Jupiter from https://github.com/zionportal/jarvis_system. Read AI-Studio/docs/jupiter-handoff.md and AI-Studio/docs/tasklog.md. Verify the checkout and running connector first. Keep the laptop's Electron app and both display sessions intact. Use local tests and avoid paid calls. Report any differences before changing the live system.

## Applications

- [AI Studio](AI-Studio/README.md) contains the web app, display receivers, Jupiter connector source, deployment notes and tests.
- [DOT](https://github.com/zionportal/jarvis_system/tree/main/DOT) is the original desktop application. It has its own runtime and remains separate.

The [tower handoff](AI-Studio/docs/jupiter-handoff.md) includes a checkout limited to AI Studio. Keep secrets, pairing codes, private account records and device settings out of this repository.
