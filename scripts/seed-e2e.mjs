import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

if (process.env.E2E_STAGING_DATABASE !== "true") {
  throw new Error("Refusing to seed: set E2E_STAGING_DATABASE=true only for a dedicated, disposable staging database.");
}
if (!process.env.DATABASE_URL || !process.env.E2E_BUYER_PASSWORD || !process.env.E2E_SELLER_PASSWORD) {
  throw new Error("DATABASE_URL and both E2E account passwords are required.");
}
const prisma = new PrismaClient();
const buyerEmail = process.env.E2E_BUYER_EMAIL || "buyer@one-market-e2e.invalid";
const sellerEmail = process.env.E2E_SELLER_EMAIL || "seller@one-market-e2e.invalid";
const passwordOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
try {
  const [buyerHash, sellerHash] = await Promise.all([
    argon2.hash(process.env.E2E_BUYER_PASSWORD, passwordOptions),
    argon2.hash(process.env.E2E_SELLER_PASSWORD, passwordOptions)
  ]);
  const [buyer, sellerUser] = await Promise.all([
    prisma.user.upsert({
      where: { email: buyerEmail },
      create: { email: buyerEmail, passwordHash: buyerHash, displayName: "ONE MARKET E2E Buyer", role: "CUSTOMER" },
      update: { passwordHash: buyerHash, displayName: "ONE MARKET E2E Buyer", role: "CUSTOMER", disabledAt: null, authVersion: { increment: 1 } }
    }),
    prisma.user.upsert({
      where: { email: sellerEmail },
      create: { email: sellerEmail, passwordHash: sellerHash, displayName: "ONE MARKET E2E Seller", role: "SELLER" },
      update: { passwordHash: sellerHash, displayName: "ONE MARKET E2E Seller", role: "SELLER", disabledAt: null, authVersion: { increment: 1 } }
    })
  ]);
  const seller = await prisma.sellerProfile.upsert({
    where: { userId: sellerUser.id },
    create: { userId: sellerUser.id, kind: "INDIVIDUAL", status: "VERIFIED_INDIVIDUAL", countryCode: "KE", contactPhone: "+254700000001" },
    update: { status: "VERIFIED_INDIVIDUAL", countryCode: "KE" }
  });
  const listing = await prisma.listing.create({
    data: {
      sellerId: seller.id, title: "ONE MARKET E2E Test Product", description: "Disposable test listing. No real goods or money.",
      category: "E2E Test", itemType: "PHYSICAL", priceMinor: 150000n, currency: "KES", countryCode: "KE",
      stock: 10, minimumOrderQuantity: 1, orderMultiple: 1, unitLabel: "test item", status: "ACTIVE"
    }
  });
  await prisma.orderItem.deleteMany({ where: { orderId: "one-market-e2e-order" } });
  await prisma.delivery.deleteMany({ where: { orderId: "one-market-e2e-order" } });
  const order = await prisma.order.upsert({
    where: { id: "one-market-e2e-order" },
    create: {
      id: "one-market-e2e-order", buyerId: buyer.id, sellerId: seller.id, countryCode: "KE", currency: "KES",
      subtotalMinor: 150000n, commissionBps: 500, commissionMinor: 7500n,
      status: "PENDING_PAYMENT", provider: "PILOT_NO_PAYMENT",
      items: { create: { listingId: listing.id, titleSnapshot: listing.title, unitPriceMinor: 150000n, quantity: 1 } }
    },
    update: { buyerId: buyer.id, sellerId: seller.id, countryCode: "KE", currency: "KES", subtotalMinor: 150000n, commissionBps: 500, commissionMinor: 7500n, status: "PENDING_PAYMENT", provider: "PILOT_NO_PAYMENT", providerPaymentRef: null, deliveryEvidenceAt: null, buyerConfirmedAt: null, items: { create: { listingId: listing.id, titleSnapshot: listing.title, unitPriceMinor: 150000n, quantity: 1 } } }
  });
  console.log(JSON.stringify({
    buyerEmail, sellerEmail, orderId: order.id,
    note: "Disposable no-payment staging fixture. Use this order only in the dedicated E2E database."
  }, null, 2));
} finally {
  await prisma.$disconnect();
}
