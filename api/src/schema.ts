import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const stops = sqliteTable(
  "stops",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    district: text("district").notNull(),
    village: text("village").notNull(),
    routeId: text("route_id").notNull(),
    seq: integer("seq").notNull(),
    location: text("location").notNull(),
    minutes: integer("minutes").notNull(),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    garbageDays: text("garbage_days").notNull(),
    recycleDays: text("recycle_days").notNull(),
  },
  (t) => [index("stops_lat_idx").on(t.lat), index("stops_district_idx").on(t.district)],
);

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
