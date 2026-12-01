import { IPlatformAdapter } from '../platform/IPlatformAdapter';

export type TelemetryEventName =
  | 'run_end'
  | 'board_deadlock'
  | 'furnace_melt'
  | 'auto_merge_basic'
  | 'idiom_trigger'
  | 'share_and_retention';

interface TelemetryEntry {
  event: TelemetryEventName;
  ts: number;
  data: Record<string, string | number | boolean>;
}

const STORAGE_KEY = 'hx_telemetry_v1';

/**
 * #17 锁定：6 大核心反杀指标埋点模块
 * 验证卡死率、熔炉使用率、一键合凡/撤销率、四字神通触发率与分享留存
 */
export class Telemetry {
  private buffer: TelemetryEntry[] = [];

  constructor(private readonly platform: IPlatformAdapter) {
    const raw = this.platform.getStorage(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.buffer = parsed.slice(-120);
      } catch {
        this.buffer = [];
      }
    }
  }

  track(event: TelemetryEventName, data: Record<string, string | number | boolean> = {}): void {
    this.buffer.push({
      event,
      ts: Date.now(),
      data
    });
    if (this.buffer.length > 120) {
      this.buffer.splice(0, this.buffer.length - 120);
    }
    this.platform.setStorage(STORAGE_KEY, JSON.stringify(this.buffer));
  }

  getSummary(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const item of this.buffer) {
      counts[item.event] = (counts[item.event] ?? 0) + 1;
    }
    return counts;
  }
}
