import { z } from 'zod';

/** Do you have a calendar link in this workspace? The link itself is only shown once. */
export const calendarSettingSchema = z.object({ createdAt: z.coerce.date().nullable() });
export type CalendarSetting = z.infer<typeof calendarSettingSchema>;

export const newCalendarSchema = z.object({ address: z.string() });
export type NewCalendar = z.infer<typeof newCalendarSchema>;
