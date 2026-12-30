import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../security/auth";

const router = Router();
const activeEventStreams = new Map<string, number>();
const messageInput = z.object({ body: z.string().trim().min(1).max(4000) }).strict();
const participantWhere = (userId: string) => ({ OR: [{ buyerId: userId }, { seller: { userId } }] });

router.post("/orders/:orderId/conversation", requireAuth, async (req, res, next) => {
  try {
    const order = await prisma.order.findFirst({
      where: {
        id: String(req.params.orderId),
        OR: [
          { buyerId: req.session.userId! },
          { seller: { userId: req.session.userId! } }
        ],
        status: { in: ["PAID", "ACCEPTED", "IN_FULFILMENT", "DELIVERED", "COMPLETED", "DISPUTED"] }
      },
      select: { id: true, buyerId: true, sellerId: true }
    });
    if (!order) return res.status(404).json({ error: "eligible_order_not_found" });
    const conversation = await prisma.conversation.upsert({
      where: { orderId: order.id },
      create: { orderId: order.id, buyerId: order.buyerId, sellerId: order.sellerId },
      update: {},
      select: { id: true, orderId: true, createdAt: true }
    });
    res.status(201).json(conversation);
  } catch (error) { next(error); }
});

router.get("/conversations", requireAuth, async (req, res, next) => {
  try {
    const userId = req.session.userId!;
    const items = await prisma.conversation.findMany({
      where: participantWhere(userId),
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        order: { select: { id: true, status: true, items: { take: 1, select: { titleSnapshot: true } } } },
        buyer: { select: { id: true, displayName: true } },
        seller: { include: { user: { select: { id: true, displayName: true } } } },
        messages: { take: 1, orderBy: { createdAt: "desc" }, select: { id: true, body: true, senderId: true, createdAt: true } }
      }
    });
    res.json({ items: items.map(item => ({
      id: item.id, orderId: item.orderId, orderStatus: item.order.status,
      listingTitle: item.order.items[0]?.titleSnapshot ?? "Order",
      otherParticipant: item.buyerId === userId ? item.seller.user.displayName : item.buyer.displayName,
      lastMessage: item.messages[0] ?? null, updatedAt: item.updatedAt
    })) });
  } catch (error) { next(error); }
});

router.get("/conversations/:id/messages", requireAuth, async (req, res, next) => {
  try {
    const userId = req.session.userId!;
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), ...participantWhere(userId) },
      select: { id: true }
    });
    if (!conversation) return res.status(404).json({ error: "conversation_not_found" });
    await prisma.message.updateMany({
      where: { conversationId: conversation.id, senderId: { not: userId }, readAt: null },
      data: { readAt: new Date() }
    });
    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "asc" },
      take: 200,
      include: { sender: { select: { id: true, displayName: true } } }
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({ items: messages });
  } catch (error) { next(error); }
});

// Same-origin Server-Sent Events provide near-real-time delivery without a third-party realtime service.
router.get("/conversations/:id/events", requireAuth, async (req, res, next) => {
  try {
    const userId = req.session.userId!;
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), ...participantWhere(userId) },
      select: { id: true }
    });
    if (!conversation) return res.status(404).json({ error: "conversation_not_found" });
    const latest = await prisma.message.findFirst({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true }
    });
    let cursor = latest?.createdAt ?? new Date(0);
    const recent = await prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true }
    });
    const activeCount = activeEventStreams.get(userId) || 0;
    if (activeCount >= 3) return res.status(429).json({ error: "too_many_message_streams" });
    activeEventStreams.set(userId, activeCount + 1);
    let released = false;
    const releaseStream = () => {
      if (released) return;
      released = true;
      const remaining = Math.max(0, (activeEventStreams.get(userId) || 1) - 1);
      if (remaining) activeEventStreams.set(userId, remaining);
      else activeEventStreams.delete(userId);
    };
    const seenIds = new Set(recent.map(message => message.id));
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write("retry: 3000\n\nevent: ready\ndata: {}\n\n");
    let closed = false;
    let checking = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    const stopStream = () => {
      closed = true;
      releaseStream();
      if (poll) clearInterval(poll);
      if (heartbeat) clearInterval(heartbeat);
    };
    res.on("close", stopStream);
    heartbeat = setInterval(() => { if (!closed) res.write(": keep-alive\\n\\n"); }, 20000);
    poll = setInterval(async () => {
      if (closed || checking) return;
      checking = true;
      try {
        const fresh = await prisma.message.findMany({
          where: { conversationId: conversation.id, createdAt: { gte: cursor } },
          orderBy: { createdAt: "asc" },
          take: 100,
          select: { id: true, senderId: true, body: true, createdAt: true }
        });
        for (const message of fresh) {
          if (seenIds.has(message.id)) continue;
          seenIds.add(message.id);
          if (message.createdAt > cursor) cursor = message.createdAt;
          if (seenIds.size > 1000) seenIds.delete(seenIds.values().next().value!);
          res.write("event: message\ndata: " + JSON.stringify(message) + "\n\n");
        }
      } catch {
        res.write("event: stream-error\ndata: {}\n\n");
        stopStream();
        res.end();
        closed = true;
      } finally { checking = false; }
    }, 2000);
    req.on("close", stopStream);
  } catch (error) { next(error); }
});

router.post("/conversations/:id/messages", requireAuth, async (req, res, next) => {
  try {
    const input = messageInput.parse(req.body);
    const userId = req.session.userId!;
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), ...participantWhere(userId) },
      select: { id: true, order: { select: { status: true } } }
    });
    if (!conversation) return res.status(404).json({ error: "conversation_not_found" });
    if (["CANCELLED", "REFUNDED"].includes(conversation.order.status)) return res.status(409).json({ error: "order_messaging_closed" });
    const message = await prisma.message.create({
      data: { conversationId: conversation.id, senderId: userId, body: input.body },
      select: { id: true, conversationId: true, senderId: true, body: true, createdAt: true }
    });
    await prisma.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
    res.status(201).json(message);
  } catch (error) { next(error); }
});

export default router;
