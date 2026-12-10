import "dotenv/config";
import { existsSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
  url.protocol !== "postgresql:" ||
  url.hostname !== "127.0.0.1" ||
  url.pathname !== "/payecheck" ||
  !url.port ||
  !url.username ||
  !url.password
) {
  throw new Error("Use the local DATABASE_URL format shown in .env.example.");
}

const directory = resolve(".local/native-postgres");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const postgres = new EmbeddedPostgres({
  databaseDir: directory,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  port: Number(url.port),
  persistent: true,
  authMethod: "scram-sha-256",
  initdbFlags: ["--encoding=UTF8"],
  postgresFlags: ["-h", url.hostname, "-c", "unix_socket_directories="],
});

if (!existsSync(join(directory, "PG_VERSION"))) await postgres.initialise();
await postgres.start();
const client = postgres.getPgClient("postgres", url.hostname);
try {
  await client.connect();
  const result = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = 'payecheck'",
  );
  if (!result.rowCount) await client.query("CREATE DATABASE payecheck");
  console.log(
    `payEcheck database ready on port ${url.port}. Press Ctrl+C to stop.`,
  );
} finally {
  await client.end();
}
