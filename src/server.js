import { createServer } from "node:http";
import pg from "pg";
import { validateBooking } from "./validation.js";

const pool = new pg.Pool({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 5432),
  user: process.env.DB_USER ?? "cowork",
  password: process.env.DB_PASSWORD ?? "local-demo-password",
  database: process.env.DB_NAME ?? "coworking",
  connectionTimeoutMillis: 3000,
  max: 10,
});
pool.on("error", (error) =>
  console.error("Idle database connection error:", error.message),
);

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384)
      throw Object.assign(new Error("Request body exceeds 16 KB."), {
        status: 413,
      });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), {
      status: 400,
    });
  }
}

const columns =
  'id, room, booked_by AS "bookedBy", starts_at AS "startsAt", ends_at AS "endsAt"';

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/health") {
      const result = await pool.query(
        "SELECT to_regclass('public.bookings') IS NOT NULL AS ready",
      );
      return send(res, result.rows[0].ready ? 200 : 503, {
        status: result.rows[0].ready ? "ready" : "not_ready",
      });
    }
    if (req.method === "GET" && url.pathname === "/bookings") {
      const result = await pool.query(
        `SELECT ${columns} FROM bookings ORDER BY starts_at, id LIMIT 100`,
      );
      return send(res, 200, { bookings: result.rows });
    }
    const single = /^\/bookings\/(\d+)$/.exec(url.pathname);
    if (req.method === "GET" && single) {
      if (Number(single[1]) > 2_147_483_647)
        return send(res, 404, { error: "Booking not found." });
      const result = await pool.query(
        `SELECT ${columns} FROM bookings WHERE id = $1`,
        [single[1]],
      );
      return result.rowCount
        ? send(res, 200, result.rows[0])
        : send(res, 404, { error: "Booking not found." });
    }
    if (req.method === "POST" && url.pathname === "/bookings") {
      if (
        !(req.headers["content-type"] ?? "")
          .toLowerCase()
          .startsWith("application/json")
      ) {
        return send(res, 415, {
          error: "Content-Type must be application/json.",
        });
      }
      const input = await readBody(req);
      const issue = validateBooking(input);
      if (issue) return send(res, 400, { error: issue });
      const result = await pool.query(
        `INSERT INTO bookings (room, booked_by, starts_at, ends_at) VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
        [input.room, input.bookedBy.trim(), input.startsAt, input.endsAt],
      );
      return send(res, 201, result.rows[0]);
    }
    return send(res, 404, { error: "Route not found." });
  } catch (error) {
    if (error.code === "23P01")
      return send(res, 409, {
        error: "Room is already booked for part of that interval.",
      });
    if (error.status) return send(res, error.status, { error: error.message });
    console.error("Request failed:", error.message);
    return send(res, 503, { error: "Service is temporarily unavailable." });
  }
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, "0.0.0.0", () =>
  console.log(`Room scheduler listening on ${port}`),
);

function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
