import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { LocalDiskStorageProvider } from "./lib/storage.js";
import { runSaudiFinalRetentionPurge } from "./modules/saudi-final/saudiFinal.service.js";
import { createApp } from "./app.js";

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`AL Doha API listening on http://localhost:${env.port}`);
});

const storageProvider = new LocalDiskStorageProvider(
  env.storageVpsLocalDir,
  env.storageR2LocalDir
);

// Daily 60-day Saudi Final photo purge timer (unref so it never blocks graceful shutdown)
const retentionTimer =
  env.nodeEnv !== "test"
    ? setInterval(() => {
        runSaudiFinalRetentionPurge(storageProvider, 60)
          .then((res) => {
            if (res.purgedCount > 0) {
              console.log(`Saudi Final 60-day purge removed ${res.purgedCount} expired photos.`);
            }
          })
          .catch((err) => {
            console.error("Saudi Final retention purge failed:", err);
          });
      }, 24 * 60 * 60 * 1000)
    : null;
retentionTimer?.unref();

async function shutdown(signal: string) {
  console.log(`Received ${signal}, closing server...`);
  if (retentionTimer) clearInterval(retentionTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
