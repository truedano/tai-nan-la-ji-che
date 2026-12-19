import { LocalNotifications } from "@capacitor/local-notifications";
import { fmtTime } from "./schedule";
import { isAndroidNative } from "./updater";

export type LeadMinutes = 5 | 10 | 15;

export interface StopReminder {
  stopId: number;
  district: string;
  village: string;
  location: string;
  stopMinutes: number;
  garbageDays: string;
  leadMinutes: LeadMinutes;
}

export interface ReminderSlot {
  isoWeekday: number;
  capWeekday: number;
  hour: number;
  minute: number;
  notificationId: number;
}

const STORAGE_KEY = "tainan-trash:reminders:v1";
const CHANNEL_ID = "tainan-trash-reminder";

export function toCapacitorWeekday(isoWeekday: number): number {
  const normalized = isoWeekday === 0 ? 7 : isoWeekday;
  return normalized === 7 ? 1 : normalized + 1;
}

export function notificationIdFor(stopId: number, isoWeekday: number): number {
  const raw = Math.abs(Math.trunc(stopId)) * 10 + (isoWeekday % 10);
  return (raw % 2_000_000_000) + 1;
}

export function computeReminderSlots(
  stopId: number,
  stopMinutes: number,
  garbageDays: string,
  leadMinutes: LeadMinutes,
): ReminderSlot[] {
  const seen = new Set<number>();
  const slots: ReminderSlot[] = [];

  for (const ch of garbageDays) {
    const rawDay = Number(ch);
    if (!Number.isInteger(rawDay) || rawDay < 0 || rawDay > 7) continue;
    const origWeekday = rawDay === 0 ? 7 : rawDay;
    if (seen.has(origWeekday)) continue;
    seen.add(origWeekday);

    let targetMinutes = stopMinutes - leadMinutes;
    let notifyWeekday = origWeekday;
    if (targetMinutes < 0) {
      targetMinutes += 1440;
      notifyWeekday = origWeekday === 1 ? 7 : origWeekday - 1;
    }

    slots.push({
      isoWeekday: notifyWeekday,
      capWeekday: toCapacitorWeekday(notifyWeekday),
      hour: Math.floor(targetMinutes / 60),
      minute: targetMinutes % 60,
      notificationId: notificationIdFor(stopId, origWeekday),
    });
  }

  return slots;
}

export function loadReminders(): StopReminder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is StopReminder =>
        typeof x === "object" &&
        x !== null &&
        typeof (x as StopReminder).stopId === "number" &&
        typeof (x as StopReminder).location === "string" &&
        typeof (x as StopReminder).stopMinutes === "number" &&
        typeof (x as StopReminder).garbageDays === "string" &&
        ((x as StopReminder).leadMinutes === 5 ||
          (x as StopReminder).leadMinutes === 10 ||
          (x as StopReminder).leadMinutes === 15),
    );
  } catch {
    return [];
  }
}

export function saveReminder(item: StopReminder): StopReminder[] {
  const list = loadReminders().filter((x) => x.stopId !== item.stopId);
  const updated = [...list, item];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function removeReminder(stopId: number): StopReminder[] {
  const updated = loadReminders().filter((x) => x.stopId !== stopId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

async function ensureNotificationPermission(): Promise<void> {
  const status = await LocalNotifications.checkPermissions();
  if (status.display !== "granted") {
    const req = await LocalNotifications.requestPermissions();
    if (req.display !== "granted") {
      throw new Error("未授權通知權限，請到系統設定開啟通知。");
    }
  }
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: "垃圾車到站提醒",
    description: "依收藏站點班表排程的本地到站前提醒",
    importance: 4,
    visibility: 1,
  });
}

export async function cancelStopNotification(
  stopId: number,
  garbageDays: string,
): Promise<StopReminder[]> {
  if (isAndroidNative()) {
    const ids = computeReminderSlots(stopId, 0, garbageDays, 5).map((s) => ({
      id: s.notificationId,
    }));
    if (ids.length > 0) {
      await LocalNotifications.cancel({ notifications: ids });
    }
  }
  return removeReminder(stopId);
}

export async function scheduleStopNotification(
  reminder: StopReminder,
): Promise<StopReminder[]> {
  if (!isAndroidNative()) {
    throw new Error("到站提醒僅支援 Android App 版本。");
  }
  await ensureNotificationPermission();

  // Cancel any existing slots for this stop before re-scheduling
  const existingIds = computeReminderSlots(
    reminder.stopId,
    reminder.stopMinutes,
    reminder.garbageDays,
    reminder.leadMinutes,
  ).map((s) => ({ id: s.notificationId }));
  if (existingIds.length > 0) {
    await LocalNotifications.cancel({ notifications: existingIds });
  }

  const slots = computeReminderSlots(
    reminder.stopId,
    reminder.stopMinutes,
    reminder.garbageDays,
    reminder.leadMinutes,
  );
  if (slots.length === 0) {
    throw new Error("此站點沒有可排程的清運日。");
  }

  const timeLabel = fmtTime(reminder.stopMinutes);
  await LocalNotifications.schedule({
    notifications: slots.map((slot) => ({
      id: slot.notificationId,
      channelId: CHANNEL_ID,
      title: `垃圾車還有 ${reminder.leadMinutes} 分鐘到站（${timeLabel}）`,
      body: `${reminder.district}${reminder.village}・${reminder.location}`,
      schedule: {
        on: {
          weekday: slot.capWeekday,
          hour: slot.hour,
          minute: slot.minute,
        },
        repeats: true,
        allowWhileIdle: true,
      },
    })),
  });

  return saveReminder(reminder);
}
