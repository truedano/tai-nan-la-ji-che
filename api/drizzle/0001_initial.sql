CREATE TABLE IF NOT EXISTS stops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  district TEXT NOT NULL,
  village TEXT NOT NULL,
  route_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  location TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  garbage_days TEXT NOT NULL,
  recycle_days TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS stops_lat_idx ON stops (lat);
CREATE INDEX IF NOT EXISTS stops_district_idx ON stops (district);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
