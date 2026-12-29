import fs from "node:fs";
const server = fs.readFileSync("src/server.ts", "utf8");
const store = fs.readFileSync("src/prisma-session-store.ts", "utf8");
const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
const checks = [
  ["Prisma session model is declared", /model Session\\s*\\{[\\s\\S]*?sid String @id[\\s\\S]*?data Json[\\s\\S]*?expiresAt DateTime/.test(schema)],
  ["Express uses the Prisma session store", /store:\\s*new PrismaSessionStore\\(\\)/.test(server)],
  ["Redis session store is no longer used", !/RedisStore/.test(server)],
  ["Session data is upserted to PostgreSQL", /prisma\\.session\\.upsert/.test(store)],
  ["Session expiry is checked when loaded", /row\\.expiresAt <= new Date\\(\\)/.test(store)],
  ["Session destroy removes persisted rows", /prisma\\.session\\.deleteMany/.test(store)],
  ["Redis is retained for rate limits, not sessions", /rate-limit cache only/.test(server) && /redis\\.eval/.test(server)]
];
let failed = false;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
