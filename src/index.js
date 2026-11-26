import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './server.js';
import { TaskStore } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const dbPath = process.env.DB_PATH ?? path.resolve(__dirname, '../data/taskflow.db');

const store = new TaskStore(dbPath);
store.seedIfEmpty();

const server = createApp(store);
server.listen(port, () => {
  console.log(`TaskFlow running at http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    store.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
