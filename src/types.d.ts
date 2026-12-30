import "express-session";
declare module "express-session" {
  interface SessionData { userId?: string; role?: "CUSTOMER" | "SELLER" | "MODERATOR" | "ADMIN"; csrfToken?: string; authVersion?: number }
}
