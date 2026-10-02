/** Reloj inyectable: los tests y el e2e fijan "ahora" sin tocar timers globales. */
export const REMINDER_CLOCK = Symbol('REMINDER_CLOCK');
export type ReminderClock = () => Date;

export const systemReminderClock: ReminderClock = () => new Date();
