import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../security/auth";

const router = Router();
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
