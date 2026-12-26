/* eslint-disable @typescript-eslint/no-explicit-any -- a loose test double for the Supabase client */
/**
 * A small in-memory stand-in for the Supabase client, enough for the member
 * app's queries, so whole screens can be exercised in tests without a network.
 * It does not enforce row-level security; it checks the app's own logic.
 */
type Row = Record<string, any>;
type Filter = (row: Row) => boolean;

export interface FakeDb {
  [table: string]: Row[];
}

let idCounter = 0;
const newId = () => `id-${++idCounter}`;

function parseOr(expr: string): Filter {
  // e.g. "driver_user_id.eq.u1,id.in.(a,b)"
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of expr) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  const filters = parts.map((p) => {
    const [col, op, ...rest] = p.split(".");
    const value = rest.join(".");
    if (op === "eq") return (r: Row) => String(r[col]) === value;
    if (op === "in") {
      const list = value.replace(/^\(|\)$/g, "").split(",");
      return (r: Row) => list.includes(String(r[col]));
    }
    throw new Error(`fakeSupabase: unsupported or() op ${op}`);
  });
  return (r) => filters.some((f) => f(r));
}

export function createFakeSupabase(db: FakeDb, opts: { userId: string; email: string; userMetadata?: Row }) {
  const calls: { table: string; op: string; payload?: unknown }[] = [];
  let session: any = {
    user: { id: opts.userId, email: opts.email, user_metadata: opts.userMetadata ?? {} },
    access_token: "t",
  };
  const listeners = new Set<(event: string, s: any) => void>();

  function embed(table: string, columns: string, rows: Row[]): Row[] {
    const m = /(\w+)\(([^)]*)\)/.exec(columns);
    if (!m) return rows;
    const [, rel, relCols] = m;
    const fk = `${rel.replace(/s$/, "")}_id`; // sports -> sport_id
    return rows.map((r) => {
      const target = (db[rel] || []).find((t) => t.id === r[fk]);
      const picked = target
        ? Object.fromEntries(relCols.split(",").map((c) => [c.trim(), target[c.trim()]]))
        : null;
      return { ...r, [rel]: picked };
    });
  }

  function builder(table: string) {
    db[table] ||= [];
    const filters: Filter[] = [];
    const orders: { col: string; asc: boolean }[] = [];
    let limitN: number | null = null;
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let payload: any = null;
    let onConflict: string[] = [];
    let columns = "*";
    let head = false;
    let count = false;
    let returnRows = false;
    let single: "one" | "maybe" | null = null;

    const run = () => {
      const all = db[table];
      const matches = () => all.filter((r) => filters.every((f) => f(r)));
      let rows: Row[] = [];
      if (op === "select") {
        rows = matches();
      } else if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        rows = items.map((i) => ({ id: newId(), created_at: new Date().toISOString(), ...i }));
        all.push(...rows);
        calls.push({ table, op, payload });
      } else if (op === "upsert") {
        const items = Array.isArray(payload) ? payload : [payload];
        rows = items.map((i) => {
          const existing = onConflict.length
            ? all.find((r) => onConflict.every((c) => r[c] === i[c]))
            : undefined;
          if (existing) return Object.assign(existing, i);
          const created = { id: newId(), created_at: new Date().toISOString(), ...i };
          all.push(created);
          return created;
        });
        calls.push({ table, op, payload });
      } else if (op === "update") {
        rows = matches();
        rows.forEach((r) => Object.assign(r, payload));
        calls.push({ table, op, payload });
      } else if (op === "delete") {
        rows = matches();
        db[table] = all.filter((r) => !rows.includes(r));
        calls.push({ table, op });
      }
      if (op === "select" || returnRows) {
        for (const o of [...orders].reverse()) {
          rows = [...rows].sort((a, b) => {
            const av = a[o.col] ?? "";
            const bv = b[o.col] ?? "";
            return (av < bv ? -1 : av > bv ? 1 : 0) * (o.asc ? 1 : -1);
          });
        }
        if (limitN != null) rows = rows.slice(0, limitN);
        rows = embed(table, columns, rows);
      }
      // Like the real client, hand back copies, never the stored rows themselves.
      rows = rows.map((r) => structuredClone(r));
      if (single) {
        if (single === "one" && rows.length !== 1) return { data: null, error: { message: "not one row" } };
        return { data: rows[0] ?? null, error: null };
      }
      if (head) return { data: null, count: rows.length, error: null };
      return { data: op === "select" || returnRows ? rows : null, count: count ? rows.length : null, error: null };
    };

    const b: any = {
      select(cols = "*", o?: { count?: string; head?: boolean }) {
        columns = cols;
        if (op !== "select") returnRows = true;
        head = !!o?.head;
        count = !!o?.count;
        return b;
      },
      insert(p: any) { op = "insert"; payload = p; return b; },
      upsert(p: any, o?: { onConflict?: string }) {
        op = "upsert"; payload = p; onConflict = o?.onConflict?.split(",") ?? []; return b;
      },
      update(p: any) { op = "update"; payload = p; return b; },
      delete() { op = "delete"; return b; },
      eq(c: string, v: any) { filters.push((r) => r[c] === v); return b; },
      neq(c: string, v: any) { filters.push((r) => r[c] !== v); return b; },
      gte(c: string, v: any) { filters.push((r) => r[c] >= v); return b; },
      in(c: string, vs: any[]) { filters.push((r) => vs.includes(r[c])); return b; },
      is(c: string, v: any) { filters.push((r) => (r[c] ?? null) === v); return b; },
      ilike(c: string, v: string) {
        filters.push((r) => String(r[c] ?? "").toLowerCase() === v.toLowerCase());
        return b;
      },
      or(expr: string) { filters.push(parseOr(expr)); return b; },
      order(col: string, o?: { ascending?: boolean }) { orders.push({ col, asc: o?.ascending !== false }); return b; },
      limit(n: number) { limitN = n; return b; },
      maybeSingle() { single = "maybe"; return b; },
      single() { single = "one"; return b; },
      then(resolve: any, reject: any) {
        try { return Promise.resolve(run()).then(resolve, reject); } catch (e) { return Promise.reject(e).then(resolve, reject); }
      },
    };
    return b;
  }

  const supabase = {
    from: (table: string) => builder(table),
    rpc: async (fn: string, args?: any) => {
      if (fn === "get_my_exec_permissions") return { data: [], error: null };
      if (fn === "get_driver_names") {
        const ids: string[] = args?._user_ids ?? [];
        return {
          data: (db.profiles || []).filter((p) => ids.includes(p.user_id)).map((p) => ({ user_id: p.user_id, full_name: p.full_name })),
          error: null,
        };
      }
      return { data: null, error: null };
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
    channel: () => {
      const ch: any = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: () => {},
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb: (event: string, s: any) => void) => {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      signOut: async () => {
        session = null;
        listeners.forEach((l) => l("SIGNED_OUT", null));
        return { error: null };
      },
      updateUser: async ({ data }: { data: Row }) => {
        session.user.user_metadata = { ...session.user.user_metadata, ...data };
        listeners.forEach((l) => l("USER_UPDATED", session));
        return { data: { user: session.user }, error: null };
      },
      signInWithIdToken: async () => ({ data: { session }, error: null }),
    },
  };

  return { supabase, db, calls };
}
