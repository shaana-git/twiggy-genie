import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { Cart, Confirmation, Order, Dish, Restaurant, STATUSES } from "./models.js";
import { blockReason, travelMinutes } from "./rules.js";
import { hashToken, newToken } from "./auth.js";
import { requireUser } from "./users.js";

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function viewCart(user: any) {
  const cart = await Cart.findOne({ userId: user.id }).lean();
  const items = (cart?.items ?? []).map((i) => ({ dishId: i.dishId, name: i.name, price: i.price!, qty: i.qty }));
  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  return { restaurantId: cart?.restaurantId ?? null, items, total };
}

// quantity SETS the amount; 0 removes the dish
export async function setItem(user: any, dishId: string, quantity: number) {
  const dish = await Dish.findById(dishId).lean();
  if (!dish) throw new AppError(404, "Dish not found");
  const current = await viewCart(user);
  const items = current.items.filter((i) => i.dishId !== dishId);

  if (quantity > 0) {
    const reason = blockReason(dish, user);
    if (reason) throw new AppError(422, `Blocked: ${reason}`);
    const r = await Restaurant.findById(dish.restaurant_id).lean();
    if (!r?.is_open) throw new AppError(409, "Restaurant is closed");
    if (r.city !== user.city) throw new AppError(409, "Restaurant is in another city");
    if (items.length && current.restaurantId !== dish.restaurant_id)
      throw new AppError(409, "Cart has another restaurant. Remove those items first");
    items.push({ dishId, name: dish.name, price: dish.price, qty: quantity });
  }

  if (!items.length) await Cart.deleteOne({ userId: user.id });
  else await Cart.updateOne(
    { userId: user.id },
    { restaurantId: quantity > 0 ? dish.restaurant_id : current.restaurantId, items },
    { upsert: true },
  );
  return viewCart(user);
}

// Re-checks everything, because the profile or restaurant may have changed
async function checkCart(user: any) {
  const cart = await viewCart(user);
  if (!cart.items.length) throw new AppError(409, "Cart is empty");
  const r = await Restaurant.findById(cart.restaurantId).lean();
  if (!r?.is_open) throw new AppError(409, "Restaurant is closed");
  const dishes = await Dish.find({ _id: { $in: cart.items.map((i) => i.dishId) } }).lean();
  for (const d of dishes) {
    const reason = blockReason(d, user);
    if (reason) throw new AppError(422, `${d.name} blocked: ${reason}`);
  }
  const eta = Math.max(...dishes.map((d) => d.prep_minutes)) + travelMinutes(r, user);
  return { ...cart, etaMinutes: eta, hash: hashToken(JSON.stringify([cart.restaurantId, cart.items])) };
}

export async function previewOrder(user: any) {
  const { hash, ...cart } = await checkCart(user);
  const confirmationId = newToken();
  await Confirmation.create({
    _id: confirmationId, userId: user.id, cartHash: hash,
    expiresAt: new Date(Date.now() + 5 * 60_000),
  });
  return {
    confirmationId, ...cart,
    overBudget: cart.total > user.budget,
    needsExtraConfirmation: cart.total > 2000,
  };
}

export async function placeOrder(user: any, confirmationId: string, highValueApproved = false) {
  const valid = { _id: confirmationId, userId: user.id, used: false, expiresAt: { $gt: new Date() } };
  const conf = await Confirmation.findOne(valid).lean();
  if (!conf) throw new AppError(409, "Invalid or expired confirmation. Preview again");

  const cart = await checkCart(user);
  if (cart.hash !== conf.cartHash) throw new AppError(409, "Cart changed. Preview again");
  if (cart.total > 2000 && !highValueApproved)
    throw new AppError(409, "Order is above ₹2000. Ask the user to approve it");

  // atomic: the same id can never place two orders
  if (!(await Confirmation.findOneAndUpdate(valid, { used: true })))
    throw new AppError(409, "Confirmation already used");

  const order = await Order.create({
    userId: user.id, restaurantId: cart.restaurantId, items: cart.items, total: cart.total,
  });
  await Cart.deleteOne({ userId: user.id });
  return { orderId: order.id, status: order.status, total: cart.total, etaMinutes: cart.etaMinutes };
}

export async function trackOrder(user: any, orderId: string) {
  const o = isValidObjectId(orderId) ? await Order.findOne({ _id: orderId, userId: user.id }).lean() : null;
  if (!o) throw new AppError(404, "Order not found");
  return { orderId, status: o.status, total: o.total, items: o.items };
}

export async function cancelOrder(user: any, orderId: string) {
  await trackOrder(user, orderId); // 404 if it isn't yours
  const done = await Order.findOneAndUpdate(
    { _id: orderId, status: { $in: ["PLACED", "ACCEPTED"] } },
    { status: "CANCELLED" },
  );
  if (!done) throw new AppError(409, "Too late to cancel");
  return { orderId, status: "CANCELLED" };
}

export function startSimulator(everyMs = 20_000) {
  setInterval(async () => {
    try {
      // go backwards, so an order moves only one step per tick
      for (let i = STATUSES.length - 2; i >= 0; i--)
        await Order.updateMany({ status: STATUSES[i] }, { status: STATUSES[i + 1] });
    } catch (e) {
      console.error("simulator:", (e as Error).message); // try again next tick
    }
  }, everyMs);
}

export const shop = Router();
shop.use(["/cart", "/orders"], requireUser);

shop.get("/cart", async (_req, res) => { res.json(await viewCart(res.locals.user)); });
shop.post("/cart/items", async (req, res) => {
  const b = z.object({ dishId: z.string(), quantity: z.number().int().min(0).max(50) }).safeParse(req.body);
  if (!b.success) throw new AppError(400, "Send dishId and quantity");
  res.json(await setItem(res.locals.user, b.data.dishId, b.data.quantity));
});
shop.post("/orders/preview", async (_req, res) => { res.json(await previewOrder(res.locals.user)); });
shop.post("/orders", async (req, res) => {
  const b = z.object({ confirmationId: z.string(), highValueApproved: z.boolean().optional() }).safeParse(req.body);
  if (!b.success) throw new AppError(400, "Send confirmationId");
  res.json(await placeOrder(res.locals.user, b.data.confirmationId, b.data.highValueApproved));
});
shop.get("/orders/:id", async (req, res) => { res.json(await trackOrder(res.locals.user, String(req.params.id))); });
shop.post("/orders/:id/cancel", async (req, res) => { res.json(await cancelOrder(res.locals.user, String(req.params.id))); });

shop.get("/orders/:id/stream", async (req, res) => {
  const user = res.locals.user;
  const id = String(req.params.id);
  await trackOrder(user, id); // 404 if it isn't this user's order

  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  let last = "";
  const push = async () => {
    try {
      const { status } = await trackOrder(user, id);
      if (status !== last) res.write(`data: ${JSON.stringify({ status })}\n\n`);
      last = status;
      if (status === "DELIVERED" || status === "CANCELLED") res.end();
    } catch {
      res.end();
    }
  };
  const timer = setInterval(() => { if (!res.writableEnded) push(); }, 2000);
  res.on("close", () => clearInterval(timer));
  await push();
});