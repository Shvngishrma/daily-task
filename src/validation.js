const ROOM = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const UTC = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/;

function parseUtc(value) {
  if (typeof value !== "string") return null;
  const match = UTC.exec(value);
  if (!match) return null;
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return null;
  const canonical = `${match[1]}.${(match[2] ?? "").padEnd(3, "0")}Z`;
  return date.toISOString() === canonical ? date : null;
}

export function validateBooking(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return "Body must be a JSON object.";
  const allowed = ["room", "bookedBy", "startsAt", "endsAt"];
  if (Object.keys(input).some((key) => !allowed.includes(key)))
    return "Body contains an unknown field.";
  if (typeof input.room !== "string" || !ROOM.test(input.room))
    return "room must be 1–40 lowercase letters, digits, underscores or hyphens.";
  if (
    typeof input.bookedBy !== "string" ||
    input.bookedBy.trim().length < 1 ||
    input.bookedBy.trim().length > 80
  )
    return "bookedBy must contain 1–80 nonblank characters.";
  const start = parseUtc(input.startsAt);
  const end = parseUtc(input.endsAt);
  if (!start || !end)
    return "startsAt and endsAt must be valid UTC timestamps such as 2027-01-01T10:00:00Z.";
  if (end <= start) return "endsAt must be after startsAt.";
  return null;
}
