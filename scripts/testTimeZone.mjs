// The time zone of the emulator tests, inherited by their processes. `TZ=... node` fails there on Windows: firebase-tools runs the command with cmd.exe.
process.env.TZ = 'Europe/Rome';
