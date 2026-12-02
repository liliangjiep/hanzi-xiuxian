/**
 * #18 锁定：五声音阶 Web Audio 国风音效引擎
 * 采用 Karplus-Strong 物理建模拨弦算法合成真实古筝泛音（宫商角徵羽：C5, D5, E5, G5, A5, C6, D6, E6），
 * 彻底杜绝廉价方波/正弦波电子音！零外部 MP3 依赖，零加载体积。
 */
declare const wx: any;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private mergeCombo = 0;
  private lastMergeTime = 0;

  /** 中国五声音阶频率表（C5 宫 - D5 商 - E5 角 - G5 徵 - A5 羽 - 高八度宫商角） */
  private static readonly PENTATONIC_HZ = [
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51
  ];

  setMuted(m: boolean): void {
    this.muted = m;
    if (!this.ctx) return;
    try {
      if (m && typeof (this.ctx as any).suspend === 'function') {
        const res = (this.ctx as any).suspend();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } else if (!m && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // 忽略部分小游戏底层音频上下文切换异常
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
          this.ctx = wx.createWebAudioContext();
        } else {
          const AudioCtx =
            (typeof window !== 'undefined' &&
              (window.AudioContext || (window as any).webkitAudioContext)) ||
            null;
          if (!AudioCtx) return null;
          this.ctx = new AudioCtx();
        }
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // 忽略挂起恢复异常
      }
    }
    return this.ctx;
  }

  /**
   * Karplus-Strong 拨弦合成器：生成温润古筝单音
   */
  private playGuzhengPluck(freqHz: number, durationSec = 0.85, gainPeak = 0.24): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const totalSamples = Math.floor(sampleRate * durationSec);
    const delaySamples = Math.max(8, Math.round(sampleRate / freqHz));
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    // 初始短脉冲激励：柔和带通噪声模拟义甲拨弦瞬间
    const ring = new Float32Array(delaySamples);
    let prev = 0;
    for (let i = 0; i < delaySamples; i++) {
      const white = Math.random() * 2 - 1;
      const filtered = prev * 0.52 + white * 0.48;
      prev = filtered;
      ring[i] = filtered * Math.sin((Math.PI * i) / delaySamples);
    }

    // 环形延迟线 + 双抽头低通衰减阻尼，呈现温润木质琴腔共鸣
    let ptr = 0;
    const damping = 0.992;
    for (let i = 0; i < totalSamples; i++) {
      const nextPtr = (ptr + 1) % delaySamples;
      const current = ring[ptr];
      data[i] = current;
      ring[ptr] = (current * 0.54 + ring[nextPtr] * 0.46) * damping;
      ptr = nextPtr;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // 叠加轻微琴箱暖共振滤波
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'peaking';
    bodyFilter.frequency.value = 420;
    bodyFilter.Q.value = 1.4;
    bodyFilter.gain.value = 3.5;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(bodyFilter);
    bodyFilter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** 温润玉石棋子落盘声 */
  playJadePlace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /** 合成升阶：随连击数按中国五声音阶逐级升调拨动古筝 */
  playMerge(isFusion = false): void {
    const nowMs = Date.now();
    if (nowMs - this.lastMergeTime < 3600) {
      this.mergeCombo = Math.min(SoundEngine.PENTATONIC_HZ.length - 1, this.mergeCombo + 1);
    } else {
      this.mergeCombo = 0;
    }
    this.lastMergeTime = nowMs;

    const baseFreq = SoundEngine.PENTATONIC_HZ[this.mergeCombo];
    this.playGuzhengPluck(baseFreq, 0.9, 0.26);

    if (isFusion) {
      // 跨字绝世融合：追加五度双音琶音，仪式感拉满
      setTimeout(() => this.playGuzhengPluck(baseFreq * 1.5, 1.05, 0.22), 75);
      setTimeout(() => this.playGuzhengPluck(baseFreq * 2.0, 1.15, 0.18), 150);
    }
  }

  /** 炼丹熔炉化字声 */
  playMelt(): void {
    this.playGuzhengPluck(659.25, 0.45, 0.16);
    setTimeout(() => this.playGuzhengPluck(880.0, 0.55, 0.18), 55);
  }

  /** 丹炉震退 / 四字神通全屏大招：战鼓低频下潜 + 古筝刮奏泛音 */
  playUltimateChord(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 低频战鼓重击
    const drum = ctx.createOscillator();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(135, now);
    drum.frequency.exponentialRampToValueAtTime(42, now + 0.38);

    const drumGain = ctx.createGain();
    drumGain.gain.setValueAtTime(0.34, now);
    drumGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    drum.connect(drumGain);
    drumGain.connect(ctx.destination);
    drum.start(now);
    drum.stop(now + 0.44);

    // 五声音阶快速刮奏流光
    const gliss = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    gliss.forEach((hz, idx) => {
      setTimeout(() => this.playGuzhengPluck(hz, 0.95, 0.16), idx * 38);
    });
  }

  /** 按钮轻击音 */
  playClick(): void {
    this.playGuzhengPluck(783.99, 0.32, 0.12);
  }
}
