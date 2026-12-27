import { useEffect, useState } from "react";
import type { SyntheticEvent } from "react";

const CITIES: Record<string, [number, number]> = {
  Chennai: [13.08, 80.27], Bengaluru: [12.97, 77.59], Mumbai: [19.08, 72.88],
  Delhi: [28.61, 77.21], Hyderabad: [17.39, 78.49], Pune: [18.52, 73.86],
};
const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];

type Msg = { from: "you" | "genie"; text: string; trace?: { tool: string; args: unknown; ok: boolean }[] };
type Cart = { items: { dishId: string; name: string; price: number; qty: number }[]; total: number };

async function api(path: string, token: string, body?: unknown) {
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Request failed. Check your inputs");
  return data;
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token") ?? "");
  const logout = () => { localStorage.removeItem("token"); setToken(""); };
  const login = (t: string) => { localStorage.setItem("token", t); setToken(t); };
  return token ? <Chat token={token} onLogout={logout} /> : <Auth onLogin={login} />;
}

function Auth({ onLogin }: { onLogin: (t: string) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const city = String(f.get("city"));
    const body: Record<string, unknown> = { email: f.get("email"), password: f.get("password") };
    if (signup) {
      const [lat, lng] = CITIES[city];
      Object.assign(body, {
        city, diet: f.get("diet"), budget: Number(f.get("budget")),
        allergens: f.getAll("allergens"),
        address: { text: f.get("address"), lat, lng },
      });
    }
    try {
      onLogin((await api(signup ? "/signup" : "/login", "", body)).token);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h1>Twiggy Genie</h1>
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} required />
      {signup && (
        <>
          <select name="city">{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</select>
          <select name="diet">
            {["veg", "jain", "eggetarian", "nonveg"].map((d) => <option key={d}>{d}</option>)}
          </select>
          <input name="address" placeholder="Area / address" required />
          <input name="budget" type="number" placeholder="Usual budget (₹)" min={1} required />
          <fieldset>
            <legend>Allergies</legend>
            {ALLERGENS.map((a) => (
              <label key={a}><input type="checkbox" name="allergens" value={a} /> {a}</label>
            ))}
          </fieldset>
        </>
      )}
      <button>{signup ? "Sign up" : "Log in"}</button>
      <button type="button" className="link" onClick={() => setSignup(!signup)}>
        {signup ? "I have an account" : "Create an account"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function Chat({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [cart, setCart] = useState<Cart>({ items: [], total: 0 });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [status, setStatus] = useState("");

    const [listening, setListening] = useState(false);

    function listen() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert("Voice needs Chrome or Edge");
    speechSynthesis.cancel();
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = false;
    let heard = "";
    // only remember what was heard; keep replacing it with the latest version
    rec.onresult = (e: any) => { heard = e.results[e.results.length - 1][0].transcript; };
    // send ONE message, after you stop speaking
    rec.onend = () => {
      setListening(false);
      if (heard.trim()) send(heard, true);
    };
    setListening(true);
    rec.start();
  }

  useEffect(() => {
    api("/cart", token).then(setCart).catch(onLogout); // bad token: log out
  }, []);

    useEffect(() => {
    if (!orderId) return;
    const stop = new AbortController();
    (async () => {
      const res = await fetch(`/api/orders/${orderId}/stream`, {
        headers: { Authorization: `Bearer ${token}` }, signal: stop.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const events = buffer.split("\n\n");
        buffer = events.pop()!; // keep the unfinished part
        for (const event of events) {
          const next: string = JSON.parse(event.slice(6)).status;
          setStatus(next);
          setMessages((m) => [...m, { from: "genie", text: `Order update: ${next.replaceAll("_", " ")}` }]);
        }
      }
    })().catch(() => {});
    return () => stop.abort();
  }, [orderId]);

      async function send(text: string, spoken = false) {
    if (!text.trim() || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { from: "you", text }]);
    try {
      const r = await api("/chat", token, { message: text });
      setMessages((m) => [...m, { from: "genie", text: r.reply, trace: r.trace }]);
      setCart(r.cart);
      setWaiting(r.awaitingConfirmation);
      if (spoken) {
        speechSynthesis.cancel(); // stop any earlier reply first
        speechSynthesis.speak(new SpeechSynthesisUtterance(r.reply.replace(/ID [a-f0-9]{24},?/, "")));
      }
      const placed = r.reply.match(/ID ([a-f0-9]{24})/);
      if (placed) setOrderId(placed[1]);
    } catch (err) {
      setMessages((m) => [...m, { from: "genie", text: (err as Error).message }]);
    }
    setBusy(false);
  }

  return (
    <div className="layout">
      <main>
        <header><h1>Twiggy Genie</h1><button className="link" onClick={onLogout}>Log out</button></header>
        <div className="messages">
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.from}`}>
              {m.text}
              {!!m.trace?.length && (
                <details>
                  <summary>{m.trace.length} tool calls</summary>
                  {m.trace.map((t, j) => <code key={j}>{t.ok ? "✓" : "✗"} {t.tool} {JSON.stringify(t.args)}</code>)}
                </details>
              )}
            </div>
          ))}
          {busy && <div className="msg genie">Thinking…</div>}
        </div>
        {waiting && <button disabled={busy} onClick={() => send("yes")}>✓ Yes, place the order</button>}
        <div style={{ display: "flex", gap: 8 }}>
          <button disabled={busy} onClick={() => send("order my usual")}> My usual</button>
          <button disabled={busy} onClick={() => send("suggest something to eat")}> Suggest for now</button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Order something…" maxLength={500} />
          <button type="button" disabled={busy || listening} onClick={listen}>
            {listening ? "Listening…" : "🎤"}
          </button>
          <button disabled={busy}>Send</button>
        </form>
      </main>
      <aside>
        <h2>Cart</h2>
        {cart.items.length === 0 && <p>Empty</p>}
        {cart.items.map((i) => <p key={i.dishId}>{i.qty} × {i.name}: ₹{i.price * i.qty}</p>)}
        <strong>Total: ₹{cart.total}</strong>
        {status && <><h2>Your order</h2><p>{status.replaceAll("_", " ")}</p></>}
      </aside>
    </div>
  );
}