import assert from "node:assert/strict";
import test from "node:test";
import { validateBooking } from "../src/validation.js";

const valid = {
  room: "room-a",
  bookedBy: "Shivangi",
  startsAt: "2027-01-01T10:00:00Z",
  endsAt: "2027-01-01T11:00:00Z",
};
test("accepts a valid room and interval", () =>
  assert.equal(validateBooking(valid), null));
test("rejects invalid dates, missing timezones and non-positive intervals", () => {
  for (const startsAt of [
    "2027-02-30T10:00:00Z",
    "2027-01-01T10:00:00",
    "invalid",
  ]) {
    assert.ok(validateBooking({ ...valid, startsAt }));
  }
  assert.ok(validateBooking({ ...valid, endsAt: valid.startsAt }));
});
test("rejects blank names, bad room ids and unknown fields", () => {
  assert.ok(validateBooking({ ...valid, bookedBy: "  " }));
  assert.ok(validateBooking({ ...valid, room: "Room A" }));
  assert.ok(validateBooking({ ...valid, admin: true }));
});
