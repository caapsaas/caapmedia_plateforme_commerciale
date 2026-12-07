export function attendanceDayBounds(
  now: Date,
  startTime = '08:30',
  toleranceMinutes = 0,
) {
  const local = new Date(now.getTime() + 3600000); // Africa/Douala: UTC+1, no DST.
  const start =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
    3600000;
  const [hStr, mStr] = (startTime || '08:30').split(':');
  const h = Number.parseInt(hStr, 10);
  const m = Number.parseInt(mStr, 10);
  const baseMinutes =
    Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 510;
  const threshold = baseMinutes + Math.max(0, toleranceMinutes || 0);
  return {
    start: new Date(start),
    end: new Date(start + 86400000),
    late: local.getUTCHours() * 60 + local.getUTCMinutes() > threshold,
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
