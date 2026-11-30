import { computeStats, filterOrdersByPeriod } from '../shared/stats';
import type { OrderRecord, PeriodFilter } from '../shared/types';

interface WorkerInput {
  id: number;
  orders: OrderRecord[];
  period: PeriodFilter;
  localeTag: string;
}

self.onmessage = (event: MessageEvent<WorkerInput>) => {
  const { id, orders, period, localeTag } = event.data;
  try {
    const filtered = filterOrdersByPeriod(orders, period);
    const stats = computeStats(filtered, localeTag);
    self.postMessage({ id, ok: true, stats });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
