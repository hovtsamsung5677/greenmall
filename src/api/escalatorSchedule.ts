import { apiGet, apiPatch } from './client';

export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface EscalatorScheduleResponse {
  reverseDays: IsoWeekday[];
  timezone: string;
  todayWeekday: IsoWeekday;
  reversedToday: boolean;
}

export const ESCALATOR_SCHEDULE_KEY = ['admin', 'escalator-schedule'] as const;

export function fetchEscalatorSchedule(): Promise<EscalatorScheduleResponse> {
  return apiGet<EscalatorScheduleResponse>('/admin/escalator-schedule');
}

export function updateEscalatorSchedule(
  reverseDays: IsoWeekday[],
): Promise<EscalatorScheduleResponse> {
  return apiPatch<EscalatorScheduleResponse>('/admin/escalator-schedule', { reverseDays });
}

export const ISO_WEEKDAYS: Array<{ value: IsoWeekday; short: string; label: string }> = [
  { value: 1, short: 'Пн', label: 'Понедельник' },
  { value: 2, short: 'Вт', label: 'Вторник' },
  { value: 3, short: 'Ср', label: 'Среда' },
  { value: 4, short: 'Чт', label: 'Четверг' },
  { value: 5, short: 'Пт', label: 'Пятница' },
  { value: 6, short: 'Сб', label: 'Суббота' },
  { value: 7, short: 'Вс', label: 'Воскресенье' },
];

export function weekdayShortLabel(weekday: number): string {
  return ISO_WEEKDAYS.find((day) => day.value === weekday)?.short ?? '';
}
