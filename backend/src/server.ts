import { users } from "./users.js";
import { mcp } from "./mcp.js";
import { shop, startSimulator, AppError } from "./shop.js";
import { catalog } from "./catalog.js";
import express from "express";
import { z } from "zod";
import { connectDb } from "./db.js";
import { User, DIETS, ALLERGENS, CITIES } from "./models.js";
import { hashToken, newToken } from "./auth.js";
import { agent } from "./agent.js";
import { fileURLToPath } from "node:url";

const profile = z.object({
  diet: z.enum(DIETS),
  allergens: z.array(z.enum(ALLERGENS)), // a typo is rejected, not ignored
  city: z.enum(CITIES),
  budget: z.number().positive(),
});

const app = express();
app.use(express.json());
app.use("/api", users);
app.use("/api", catalog);
app.use(mcp);
app.use("/api", agent);

app.use("/api", shop);

app.use(express.static(fileURLToPath(new URL("../../frontend/dist", import.meta.url))));

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
  const e = err as any;
  const status = e?.statusCode ?? e?.lastError?.statusCode;
  if (status === 429 || status === 503) {
    console.error("Gemini:", status, e?.lastError?.message ?? e?.message);
    return res.status(429).json({ error: "Genie is busy right now (AI limit reached). Please try again later." });
  }
  
    if ((err as any)?.name === "TimeoutError")
    return res.status(504).json({ error: "Genie took too long. Please try again." });

  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

app.post("/api/eval/token", async (req, res) => {
  const parsed = profile.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const token = newToken();
  await User.create({ ...parsed.data, tokenHashes: [hashToken(token)] });
  res.json({ token });
});

await connectDb();
startSimulator();
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API on http://localhost:${port}`));