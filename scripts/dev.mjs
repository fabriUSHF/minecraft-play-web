// Desarrollo: servidor con recarga en :8080 y cliente con recarga en http://localhost:5173
import { spawn } from 'node:child_process';
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
const kids = [run(['--watch', 'server/main.ts']), run(['node_modules/vite/bin/vite.js'])];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', stop);
