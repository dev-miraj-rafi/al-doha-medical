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

// Rolling 3-month calendar purge for isolated Saudi Final records & photos
const runPurgeLogged = () => {
  runSaudiFinalRetentionPurge(storageProvider)
    .then((res) => {
      if (res.purgedCount > 0) {
        console.log(
          `Saudi Final 3-month purge removed ${res.purgedCount} expired records (before ${res.cutoffMonthYmd}).`
        );
      }
    })
    .catch((err) => {
      console.error("Saudi Final retention purge failed:", err);
    });
};

if (env.nodeEnv !== "test") {
  runPurgeLogged();
}

const retentionTimer =
  env.nodeEnv !== "test"
    ? setInterval(runPurgeLogged, 24 * 60 * 60 * 1000)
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
