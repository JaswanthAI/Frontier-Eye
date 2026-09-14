/**
 * Professional military / SOC date & timestamp formatter.
 * Ensures all alert, incident, and telemetry timestamps are displayed
 * consistently, professionally, and without missing date components.
 */

export function formatMilitaryDate(val?: string | null): string {
  if (!val || typeof val !== 'string') return 'N/A';

  const trimmed = val.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return 'N/A';

  // If already in "YYYY-MM-DD HH:mm:ss UTC" format, return cleaned
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(\s+UTC)?$/i.test(trimmed)) {
    return trimmed.toUpperCase().includes('UTC') ? trimmed : `${trimmed} UTC`;
  }

  // If it's only a time like "14:32:18" or "14:32:18 UTC", attach current date
  if (/^\d{2}:\d{2}(:\d{2})?(\s+UTC)?$/i.test(trimmed)) {
    const today = new Date().toISOString().split('T')[0];
    const timeOnly = trimmed.replace(/\s+UTC/i, '');
    const fullTime = timeOnly.length === 5 ? `${timeOnly}:00` : timeOnly;
    return `${today} ${fullTime} UTC`;
  }

  // Parse ISO date strings or Date parsable strings
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    const hh = String(parsed.getUTCHours()).padStart(2, '0');
    const mm = String(parsed.getUTCMinutes()).padStart(2, '0');
    const ss = String(parsed.getUTCSeconds()).padStart(2, '0');
    return `${y}-${m}-${d} ${hh}:${mm}:${ss} UTC`;
  }

  return trimmed;
}

export function formatDisplayDate(val?: string | null): string {
  if (!val || typeof val !== 'string') return 'N/A';
  const military = formatMilitaryDate(val);
  if (military === 'N/A') return 'N/A';
  const parts = military.split(' ');
  if (parts.length >= 2) {
    const [datePart, timePart] = parts;
    const [y, m, d] = datePart.split('-');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthIdx = parseInt(m, 10) - 1;
    const monthName = monthNames[monthIdx] || m;
    return `${monthName} ${d}, ${y} · ${timePart} UTC`;
  }
  return military;
}

export function formatTimeAgo(val?: string | null): string {
  if (!val || typeof val !== 'string') return 'N/A';
  const military = formatMilitaryDate(val);
  if (military === 'N/A') return 'N/A';
  const isoStr = military.replace(' UTC', 'Z').replace(' ', 'T');
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return 'N/A';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}
