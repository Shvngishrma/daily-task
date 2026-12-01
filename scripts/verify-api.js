import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = process.env.APP_BASE_URL ?? "http://127.0.0.1:38615";
const request = async (path, options) => {
  const response = await fetch(`${base}${path}`, options);
  return { status: response.status, body: await response.json() };
};
const post = (body) =>
  request("/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

if (process.argv[2] === "--check-persistence") {
  const id = process.argv[3];
  assert.match(id ?? "", /^\d+$/, "Provide a booking ID to check.");
  const result = await request(`/bookings/${id}`);
  assert.equal(
    result.status,
    200,
    "Booking should still be present after container recreation.",
  );
  assert.equal(String(result.body.id), id);
  console.log(
    `PASS persisted booking ${id}: ${result.body.room} ${result.body.startsAt}–${result.body.endsAt}`,
  );
} else {
  const prefix = `verify-${randomUUID().slice(0, 8)}`;
  const input = {
    room: prefix,
    bookedBy: "Asha",
    startsAt: "2027-01-15T10:00:00Z",
    endsAt: "2027-01-15T11:00:00Z",
  };
  const health = await request("/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ready");
  console.log("PASS application health: 200 ready");
  const first = await post(input);
  assert.equal(first.status, 201);
  console.log(
    `PASS booking created: 201 id=${first.body.id} room=${first.body.room}`,
  );
  const overlap = await post({
    ...input,
    startsAt: "2027-01-15T10:30:00Z",
    endsAt: "2027-01-15T11:30:00Z",
  });
  assert.equal(overlap.status, 409);
  console.log("PASS overlapping booking in the same room: 409");
  const adjacent = await post({
    ...input,
    startsAt: input.endsAt,
    endsAt: "2027-01-15T12:00:00Z",
  });
  assert.equal(adjacent.status, 201);
  console.log("PASS adjacent booking at the end boundary: 201");
  const other = await post({ ...input, room: `${prefix}-other` });
  assert.equal(other.status, 201);
  console.log("PASS same time in another room: 201");
  const invalid = await post({
    ...input,
    startsAt: input.endsAt,
    endsAt: input.startsAt,
  });
  assert.equal(invalid.status, 400);
  console.log("PASS reversed interval: 400");
  const raceRoom = `${prefix}-race`;
  const race = await Promise.all([
    post({ ...input, room: raceRoom, bookedBy: "Lee" }),
    post({ ...input, room: raceRoom, bookedBy: "Sam" }),
  ]);
  assert.deepEqual(race.map((result) => result.status).sort(), [201, 409]);
  console.log("PASS simultaneous overlapping bookings: one 201 and one 409");
  console.log(`PERSISTENCE_ID=${first.body.id}`);
}
