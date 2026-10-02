const MS_PER_SECOND = 1000;

/** Desfase de la zona respecto a UTC, en ms, en el instante dado. */
const zoneOffsetMs = (instantMs: number, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtcMs = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  const truncatedInstantMs =
    Math.floor(instantMs / MS_PER_SECOND) * MS_PER_SECOND;
  return asUtcMs - truncatedInstantMs;
};

const MS_PER_DAY = 86_400_000;

/**
 * Convierte una fecha y hora locales de una zona (`YYYY-MM-DD` + `HH:mm`) al
 * instante real. Solo usa Intl: el desfase se calcula en la fecha pedida, asi
 * que respeta el horario de verano. La regla es la misma en toda zona:
 * - una hora que no existe (salto de primavera) cae en la hora que sigue al
 *   salto, es decir, se interpreta con el desfase vigente antes del cambio;
 * - una hora repetida (cambio de otono) toma la primera de las dos.
 */
export const localDateTimeToInstant = (
  dateKey: string,
  time: string,
  timeZone: string,
): Date => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wallClockAsUtcMs = Date.UTC(year, month - 1, day, hour, minute);

  // Desfase vigente antes de ese dia: es el "primero" en un cambio.
  const offsetBefore = zoneOffsetMs(wallClockAsUtcMs - MS_PER_DAY, timeZone);
  const beforeGuessMs = wallClockAsUtcMs - offsetBefore;
  const offsetAtGuess = zoneOffsetMs(beforeGuessMs, timeZone);
  if (offsetAtGuess === offsetBefore) return new Date(beforeGuessMs);

  // El desfase cambio antes de ese instante. Si el nuevo desfase es coherente
  // con la hora pedida, es una hora normal posterior al cambio.
  const afterGuessMs = wallClockAsUtcMs - offsetAtGuess;
  if (zoneOffsetMs(afterGuessMs, timeZone) === offsetAtGuess) {
    return new Date(afterGuessMs);
  }

  // Ningun desfase la hace coherente: cae en un salto. Con el desfase previo
  // queda justo despues del salto.
  return new Date(beforeGuessMs);
};
