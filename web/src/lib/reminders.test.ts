// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  computeReminderSlots,
  loadReminders,
  notificationIdFor,
  removeReminder,
  saveReminder,
  toCapacitorWeekday,
  type StopReminder,
} from "./reminders";

describe("reminders pure logic", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("maps ISO weekday (1=Mon..7=Sun) to Capacitor weekday (1=Sun..7=Sat)", () => {
    expect(toCapacitorWeekday(1)).toBe(2); // Mon -> 2
    expect(toCapacitorWeekday(5)).toBe(6); // Fri -> 6
    expect(toCapacitorWeekday(6)).toBe(7); // Sat -> 7
    expect(toCapacitorWeekday(7)).toBe(1); // Sun -> 1
    expect(toCapacitorWeekday(0)).toBe(1); // 0 (Sun) -> 1
  });

  it("generates deterministic positive 31-bit notification IDs per stop and weekday", () => {
    const id1 = notificationIdFor(1234, 1);
    const id2 = notificationIdFor(1234, 2);
    const id3 = notificationIdFor(5678, 1);
    expect(id1).toBeGreaterThan(0);
    expect(id1).toBeLessThan(2_147_483_647);
    expect(new Set([id1, id2, id3]).size).toBe(3);
  });

  it("computes reminder slots for normal evening pickup", () => {
    // 19:05 = 1145 mins, 10 mins early -> 18:55 on Mon(2), Tue(3), Thu(5), Sat(7)
    const slots = computeReminderSlots(42, 19 * 60 + 5, "1246", 10);
    expect(slots).toHaveLength(4);
    expect(slots[0]).toEqual({
      isoWeekday: 1,
      capWeekday: 2,
      hour: 18,
      minute: 55,
      notificationId: notificationIdFor(42, 1),
    });
    expect(slots[3]).toEqual({
      isoWeekday: 6,
      capWeekday: 7,
      hour: 18,
      minute: 55,
      notificationId: notificationIdFor(42, 6),
    });
  });

  it("wraps around midnight to previous weekday when leadMinutes exceeds stopMinutes", () => {
    // 00:05 = 5 mins, 15 mins early -> 23:50 on previous day (Mon 1 -> Sun 7 -> capWeekday 1)
    const slots = computeReminderSlots(99, 5, "1", 15);
    expect(slots).toEqual([
      {
        isoWeekday: 7,
        capWeekday: 1,
        hour: 23,
        minute: 50,
        notificationId: notificationIdFor(99, 1),
      },
    ]);
  });

  it("persists, updates, and removes reminders in localStorage", () => {
    const sample: StopReminder = {
      stopId: 101,
      district: "東區",
      village: "崇善里",
      location: "中華東路三段100號",
      stopMinutes: 19 * 60 + 30,
      garbageDays: "1246",
      leadMinutes: 10,
    };

    expect(loadReminders()).toEqual([]);
    saveReminder(sample);
    expect(loadReminders()).toEqual([sample]);

    saveReminder({ ...sample, leadMinutes: 15 });
    expect(loadReminders()).toEqual([{ ...sample, leadMinutes: 15 }]);

    removeReminder(101);
    expect(loadReminders()).toEqual([]);
  });
});
