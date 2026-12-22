import { isOpenOpportunity, opportunityProbability } from './opportunities';

/** Calendar-day priorities. Dates come from SQL as YYYY-MM-DD, without timezone conversion. */
export function commercialPriorities(opportunities: Record<string, unknown>[], today: string) {
  const currentDay = Date.parse(today + 'T00:00:00Z');
  const open = opportunities.filter((item) => isOpenOpportunity(item.estado));
  const items = open.map((item): Record<string, unknown> & { closeDate: string; days: number | null } => {
    const closeDate = String(item.fecha_cierre ?? '');
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(closeDate) ? Date.parse(closeDate + 'T00:00:00Z') : NaN;
    const validDate = Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === closeDate;
    const days = validDate ? Math.round((timestamp - currentDay) / 86_400_000) : null;
    return { ...item, closeDate: validDate ? closeDate : '', days };
  }).sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || Number(b.valor_estimado || 0) - Number(a.valor_estimado || 0));
  return [
    { key: 'all', label: 'Por atender', items },
    { key: 'overdue', label: 'Cierre vencido', items: items.filter((item) => item.days !== null && item.days < 0) },
    { key: 'week', label: 'Próximos 7 días', items: items.filter((item) => item.days !== null && item.days >= 0 && item.days <= 7) },
    { key: 'high', label: 'Alta probabilidad', items: items.filter((item) => (opportunityProbability(item.dias)?.code ?? item.probabilidad) === 'ALTA') },
  ];
}
