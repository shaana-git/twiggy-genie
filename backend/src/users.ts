import { Router, type Request, type Response, type NextFunction } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User, DIETS, ALLERGENS, CITIES } from "./models.js";
import { hashToken, newToken } from "./auth.js";

const credentials = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(8).max(72),
});

const signup = credentials.extend({
  diet: z.enum(DIETS),
  allergens: z.array(z.enum(ALLERGENS)),
  city: z.enum(CITIES),
  budget: z.number().positive(),
  address: z.object({ text: z.string(), lat: z.number(), lng: z.number() }),
});

// Checks "Authorization: Bearer <token>". MCP will use the same tokens.
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const user = token ? await User.findOne({ tokenHashes: hashToken(token) }) : null;
  if (!user) return res.status(401).json({ error: "Invalid or missing token" });
  res.locals.user = user;
  next();
}

export const users = Router();

users.post("/signup", async (req, res) => {
  const parsed = signup.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const { password, ...profile } = parsed.data;
  if (await User.exists({ email: profile.email }))
    return res.status(409).json({ error: "Email already registered" });

  const token = newToken();
  await User.create({
    ...profile,
    passwordHash: await bcrypt.hash(password, 10),
    tokenHashes: [hashToken(token)],
  });
  res.status(201).json({ token });
});

users.post("/login", async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

  const user = await User.findOne({ email: parsed.data.email });
  const ok = user?.passwordHash && (await bcrypt.compare(parsed.data.password, user.passwordHash));
  if (!user || !ok) return res.status(401).json({ error: "Wrong email or password" });

  const token = newToken();
  // keep only the 5 latest logins
  await User.updateOne(
    { _id: user._id },
    { $push: { tokenHashes: { $each: [hashToken(token)], $slice: -5 } } },
  );
  res.json({ token });
});

users.get("/me", requireUser, (_req, res) => {
  const { email, diet, allergens, city, budget, address } = res.locals.user;
  res.json({ email, diet, allergens, city, budget, address });
});