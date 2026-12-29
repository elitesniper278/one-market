import session from "express-session";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";

function expiryOf(value: session.SessionData): Date {
  if (value.cookie.expires) return new Date(value.cookie.expires);
  const maxAge = typeof value.cookie.maxAge === "number" ? value.cookie.maxAge : 8 * 60 * 60 * 1000;
  return new Date(Date.now() + maxAge);
}

/** PostgreSQL-backed session store. Redis remains only an expendable rate-limit cache. */
export class PrismaSessionStore extends session.Store {
  get(sid: string, callback: (err: any, value?: session.SessionData | null) => void): void {
    void prisma.session.findUnique({ where: { sid } }).then((row) => {
      if (!row || row.expiresAt <= new Date()) {
        if (row) void prisma.session.deleteMany({ where: { sid } }).catch(() => undefined);
        callback(null, null);
        return;
      }
      callback(null, row.data as unknown as session.SessionData);
    }).catch((error) => callback(error));
  }

  set(sid: string, value: session.SessionData, callback?: (err?: any) => void): void {
    const data = JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
    void prisma.session.upsert({
      where: { sid },
      create: { sid, data, expiresAt: expiryOf(value) },
      update: { data, expiresAt: expiryOf(value) }
    }).then(() => callback?.()).catch((error) => callback?.(error));
  }

  touch(sid: string, value: session.SessionData, callback?: (err?: any) => void): void {
    void prisma.session.updateMany({
      where: { sid },
      data: { expiresAt: expiryOf(value) }
    }).then(() => callback?.()).catch((error) => callback?.(error));
  }

  destroy(sid: string, callback?: (err?: any) => void): void {
    void prisma.session.deleteMany({ where: { sid } })
      .then(() => callback?.()).catch((error) => callback?.(error));
  }
}
