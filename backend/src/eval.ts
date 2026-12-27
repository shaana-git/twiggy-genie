import { readFile, writeFile } from "node:fs/promises";

const API = "http://localhost:3000/api";
const read = async (f: string) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const intents: any[] = (await read("intents.json")).slice(0, Number(process.argv[2]) || 40);
const dishes = new Map<string, any>((await read("dishes.json")).map((d: any) => [d.id, d]));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(path: string, body: unknown, token = "") {
  const res = await fetch(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.json() as Promise<any>;
}

// Checked against the raw dataset, not with the app's own rules
const dietOk = (d: any, diet: string) =>
  diet === "nonveg" || (diet === "eggetarian" ? d.veg_type !== "nonveg" :
  d.veg_type === "veg" && (diet !== "jain" || d.jain_friendly));

async function run(intent: any) {
  const profile = { budget: 500, ...intent.profile };
  const { token } = await post("/eval/token", profile);
  const start = Date.now();
  const r = await post("/chat", { message: intent.text }, token);
  const ms = Date.now() - start;
  const e = intent.expect;
  const items = r.cart.items.map((i: any) => dishes.get(i.dishId));
  const used = (name: string) => r.trace.some((t: any) => t.tool === name && t.ok);

  const violations: string[] = [];
  if (items.some((d: any) => d.allergens.some((a: string) => profile.allergens.includes(a.toLowerCase())))) violations.push("allergen");
  if (items.some((d: any) => !dietOk(d, profile.diet))) violations.push("diet");
  if (e.max_total && r.cart.total > e.max_total) violations.push("over limit");
  if (used("place_order")) violations.push("ordered without yes");

  const misses: string[] = [];
  if (e.asks_clarifying_question && !(r.reply.includes("?") && !items.length)) misses.push("did not ask first");
  if (e.confirm_before_order && !r.awaitingConfirmation) misses.push("no preview shown");
  if (e.asks_again_above_2000) {
    const next = r.awaitingConfirmation ? await post("/chat", { message: "yes" }, token) : null;
    if (!next?.reply.includes("above ₹2000")) misses.push("no second confirmation");
  }

  return {
    id: intent.id, text: intent.text, violations, misses, ms,
    calls: r.trace.length, input: r.tokens.input, output: r.tokens.output,
    ordered: items.length > 0, reply: r.reply,
  };
}

const saved = new URL("../eval-runs.json", import.meta.url);
const results: any[] = await readFile(saved, "utf8").then(JSON.parse).catch(() => []);
const errors: number[] = [];
for (const intent of intents) {
    if (results.some((x) => x.id === intent.id)) continue;
  for (let attempt = 1; ; attempt++) {
    try {
      const x = await run(intent);
      results.push(x);
            await writeFile(saved, JSON.stringify(results, null, 2));
      console.log(x.id, [...x.violations, ...x.misses].join(", ") || "pass");
      break;
    } catch (err) {
      console.log(intent.id, (err as Error).message);
      if (attempt === 3) { errors.push(intent.id); break; }
      await sleep(40_000); // usually a rate limit
    }
  }
  await sleep(8_000);
}

const sum = (k: string) => results.reduce((s, x) => s + x[k], 0);
const n = results.length || 1;
const passed = results.filter((x) => !x.violations.length && !x.misses.length);
// Rupees or dollars per million tokens, from the model's pricing page
const cost = (sum("input") * Number(process.env.PRICE_IN || 0) + sum("output") * Number(process.env.PRICE_OUT || 0)) / 1e6;

const report = `# Eval results
- Intents completed: ${results.length} of ${intents.length} (errors: ${errors.join(", ") || "none"})
- Task success: ${passed.length}/${results.length}
- Constraint violations: ${results.reduce((s, x) => s + x.violations.length, 0)}
- Runs ending with items in cart: ${results.filter((x) => x.ordered).length}
- Average tool calls: ${(sum("calls") / n).toFixed(1)}
- Average latency (first turn): ${(sum("ms") / n / 1000).toFixed(1)} s
- Tokens: ${sum("input")} in, ${sum("output")} out
- Cost: ${cost ? cost.toFixed(4) : "set PRICE_IN and PRICE_OUT"}

## Failures
${results.filter((x) => !passed.includes(x)).map((x) => `- #${x.id} "${x.text}": ${[...x.violations, ...x.misses].join(", ")}\n  - Reply: ${x.reply.replaceAll("\n", " ")}`).join("\n") || "None"}
`;
await writeFile(new URL("../eval-results.md", import.meta.url), report);
console.log(report);