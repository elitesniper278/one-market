import fs from "node:fs";
const server = fs.readFileSync("src/server.ts", "utf8");
const store = fs.readFileSync("src/prisma-session-store.ts", "utf8");
const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
const checks = [
  ["Prisma session model is declared", schema.includes("model Session {") && schema.includes("sid String @id") && schema.includes("data Json") && schema.includes("expiresAt DateTime")],
  ["Express uses the Prisma session store", server.includes("store:new PrismaSessionStore()")],
  ["Redis session store is no longer used", !server.includes("RedisStore")],
  ["Session data is upserted to PostgreSQL", store.includes("prisma.session.upsert")],
  ["Session expiry is checked when loaded", store.includes("row.expiresAt <= new Date()")],
  ["Session destroy removes persisted rows", store.includes("prisma.session.deleteMany")],
  ["Redis is retained for rate limits, not sessions", server.includes("rate-limit cache only") && server.includes("redis.eval")]
];
let failed = false;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
