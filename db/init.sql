CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS bookings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room text NOT NULL CHECK (room ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  booked_by text NOT NULL CHECK (length(trim(booked_by)) BETWEEN 1 AND 80),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_interval CHECK (ends_at > starts_at),
  CONSTRAINT no_room_overlap EXCLUDE USING gist (
    room WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
);
