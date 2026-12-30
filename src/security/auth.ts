import type { Request, Response, NextFunction } from "express";
import { prisma } from "../db";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.session.userId;
    if (!userId) return res.status(401).json({ error: "authentication_required" });
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, disabledAt: true, authVersion: true }
    });
    if (!user || user.disabledAt || req.session.authVersion !== user.authVersion) {
      await new Promise<void>((resolve) => req.session.destroy(() => resolve()));
      res.clearCookie("om.sid", { path: "/" });
      return res.status(401).json({ error: "account_unavailable" });
    }
    // Do not trust stale role data stored in a long-lived session.
    req.session.role = user.role;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: Array<"CUSTOMER" | "SELLER" | "MODERATOR" | "ADMIN">) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "authentication_required" });
      // Never authorize a privileged action from a role cached in a session.
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, disabledAt: true, authVersion: true } });
      if (!user || user.disabledAt || req.session.authVersion !== user.authVersion) {
        await new Promise<void>((resolve) => req.session.destroy(() => resolve()));
        res.clearCookie("om.sid", { path: "/" });
        return res.status(401).json({ error: "account_unavailable" });
      }
      req.session.role = user.role;
      if (!roles.includes(user.role)) return res.status(403).json({ error: "forbidden" });
      next();
    } catch (error) { next(error); }
  };
}
