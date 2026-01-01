export function finish(start, minutes) {
  if (!start || !Number.isInteger(minutes) || minutes < 0) return '—';
  const [hour, minute] = start.split(':').map(Number);
  const end = (hour * 60 + minute + minutes) % 1440;
  return [Math.floor(end / 60), end % 60].map(value => String(value).padStart(2, '0')).join(':');
}
