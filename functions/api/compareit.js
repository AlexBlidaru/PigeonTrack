// CompareIt online storage: the whole apartment list as one JSON value in the
// existing D1 `settings` table, under its own key. PigeonTrack data untouched.
// No account/password, by the owner's choice: anyone with the link sees it.

const KEY = "compareit_apartments_v1";
const MAX_BYTES = 200000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function ensureTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)"
  ).run();
}

// GET /api/compareit -> { apartments: [...] | null, updatedAt }
// null means nothing was ever saved online (client may migrate local data).
export async function onRequestGet(context) {
  const { env } = context;
  await ensureTable(env);
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?")
    .bind(KEY)
    .first();
  if (!row || row.value == null) return json({ apartments: null, updatedAt: null });
  try {
    const data = JSON.parse(row.value);
    return json({
      apartments: Array.isArray(data.apartments) ? data.apartments : [],
      updatedAt: data.updatedAt || null,
    });
  } catch {
    return json({ apartments: [], updatedAt: null });
  }
}

// PUT /api/compareit { apartments: [...] } -> replaces the saved list.
export async function onRequestPut(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Cerere invalida" }, 400);
  }
  if (!body || !Array.isArray(body.apartments)) {
    return json({ error: "Lipseste lista de apartamente" }, 400);
  }
  const apartments = body.apartments.filter(
    (a) => a && typeof a === "object" && typeof a.nume === "string"
  );
  const value = JSON.stringify({ apartments, updatedAt: new Date().toISOString() });
  if (value.length > MAX_BYTES) return json({ error: "Date prea mari" }, 413);
  await ensureTable(env);
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) " +
      "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(KEY, value)
    .run();
  return json({ ok: true, count: apartments.length });
}
