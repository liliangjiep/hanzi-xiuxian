/**
 * v5.0 国风多轨程序化音乐（BGM）与 10 类节流战斗打击音效引擎
 * - 0 KB 外部 MP3 依赖，100% 兼容微信小游戏 WebAudioContext 与 H5 AudioContext；
 * - 内置 4 套随战况实时切换的国风 BGM（山门古筝洞箫 / 青云琵琶破阵 / 长坂急鼓Boss战 / 丹炉残血警报）；
 * - 内置 10 类战斗打击音效并带毫秒级并发节流锁，40+ 浩荡怪潮同屏激战绝不爆音卡顿！
 */
declare const wx: any;

export type BgmMode = 'none' | 'home' | 'battle_normal' | 'battle_boss' | 'battle_crisis';

export type CombatSfxKind =
  | 'sword'
  | 'fire'
  | 'thunder'
  | 'ice'
  | 'melee_clash'
  | 'mob_kill'
  | 'trap_boom'
  | 'boss_horn'
  | 'furnace_hit'
  | 'victory';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private mergeCombo = 0;
  private lastMergeTime = 0;

  private currentBgm: BgmMode = 'none';
  private bgmStep = 0;
  private bgmKeyShift = 1.0; // 随 30 关大地图自动微调五声宫商调式
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private lastSfxMs: Record<string, number> = {};

  /** 中国五声音阶频率表（C5 宫 - D5 商 - E5 角 - G5 徵 - A5 羽 - 高八度） */
  private static readonly PENTATONIC_HZ = [
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51
  ];

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) {
      this.stopBgmTimer();
    } else if (this.currentBgm !== 'none') {
      this.startBgmTimer();
    }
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

  /** 按当前秘境章节微调古曲调式（宫/商/徵/羽轮转，久听不腻） */
  setBiomeMusicalShift(chapterIndex: number): void {
    const shifts = [1.0, 1.122, 0.891, 1.059, 0.944];
    this.bgmKeyShift = shifts[Math.abs(chapterIndex - 1) % shifts.length];
  }

  /** 切换动态国风背景音乐模式（相同模式幂等不重开） */
  setBgmMode(mode: BgmMode): void {
    if (this.currentBgm === mode) return;
    this.currentBgm = mode;
    this.bgmStep = 0;
    this.stopBgmTimer();
    if (mode !== 'none' && !this.muted) {
      this.startBgmTimer();
    }
  }

  private stopBgmTimer(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private startBgmTimer(): void {
    this.stopBgmTimer();
    const stepMs =
      this.currentBgm === 'home'
        ? 420
        : this.currentBgm === 'battle_normal'
          ? 250
          : this.currentBgm === 'battle_boss'
            ? 185
            : 150;
    this.bgmTimer = setInterval(() => {
      if (this.muted || this.currentBgm === 'none') return;
      this.tickBgmSequencer();
    }, stepMs);
  }

  private tickBgmSequencer(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const s = this.bgmStep++;
    const k = this.bgmKeyShift;

    if (this.currentBgm === 'home') {
      // 【山门云水引】：温润古筝分解琶音 + 空灵洞箫长韵
      const melody = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66];
      const hz = melody[s % melody.length] * k;
      if (s % 2 === 0) {
        this.playGuzhengPluck(hz, 1.1, 0.055);
      }
      if (s % 8 === 0) {
        this.playXiaoFlute(hz * 2, 1.45, 0.032);
      }
    } else if (this.currentBgm === 'battle_normal') {
      // 【青云破阵曲】：轻快琵琶轮指 + 低沉行军鼓点 + 木鱼节拍
      const riff = [293.66, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 261.63, 293.66, 392.0, 329.63, 293.66, 261.63, 220.0, 261.63];
      const hz = riff[s % riff.length] * k;
      if (s % 4 === 0) {
        this.playWarDrum(92, 0.16, 0.085);
      } else if (s % 4 === 2) {
        this.playWoodClap(0.025);
      }
      if (s % 2 === 0 || s % 7 === 0) {
        this.playGuzhengPluck(hz * 1.5, 0.42, 0.052);
      }
    } else if (this.currentBgm === 'battle_boss') {
      // 【长坂急鼓·天劫临】：中国大鼓急促双点 + 堂鼓滚奏 + 激昂古筝战弦
      const drumPattern = [1, 0, 1, 1, 0, 1, 0, 1];
      if (drumPattern[s % 8]) {
        this.playWarDrum(s % 8 === 0 ? 115 : 86, 0.18, s % 8 === 0 ? 0.13 : 0.085);
      }
      if (s % 4 === 2) {
        this.playWoodClap(0.04);
      }
      const bossNotes = [220.0, 261.63, 293.66, 329.63, 392.0, 329.63, 440.0, 392.0];
      if (s % 2 === 0) {
        this.playGuzhengPluck(bossNotes[(s >> 1) % bossNotes.length] * 2 * k, 0.45, 0.068);
      }
    } else if (this.currentBgm === 'battle_crisis') {
      // 【丹炉告急变奏】：急促双倍战鼓 + 铜钲警示泛音
      this.playWarDrum(s % 2 === 0 ? 124 : 94, 0.14, s % 2 === 0 ? 0.14 : 0.08);
      if (s % 8 === 0) {
        this.playBellTone(880 * k, 0.35, 0.055);
      }
      if (s % 2 === 1) {
        const urgent = [440, 523.25, 587.33, 659.25];
        this.playGuzhengPluck(urgent[s % urgent.length] * k, 0.3, 0.06);
      }
    }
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

  private canPlayThrottled(key: string, minIntervalMs: number): boolean {
    const now = Date.now();
    const prev = this.lastSfxMs[key] ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastSfxMs[key] = now;
    return true;
  }

  /** Karplus-Strong 拨弦合成器：生成温润古筝/琵琶单音 */
  private playGuzhengPluck(freqHz: number, durationSec = 0.85, gainPeak = 0.22): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const totalSamples = Math.max(64, Math.floor(sampleRate * durationSec));
    const delaySamples = Math.max(8, Math.round(sampleRate / Math.max(80, freqHz)));
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const data = buffer.getChannelData(0);

    const ring = new Float32Array(delaySamples);
    let prev = 0;
    for (let i = 0; i < delaySamples; i++) {
      const white = Math.random() * 2 - 1;
      const filtered = prev * 0.52 + white * 0.48;
      prev = filtered;
      ring[i] = filtered * Math.sin((Math.PI * i) / delaySamples);
    }

    let ptr = 0;
    const damping = 0.991;
    for (let i = 0; i < totalSamples; i++) {
      const nextPtr = (ptr + 1) % delaySamples;
      const current = ring[ptr];
      data[i] = current;
      ring[ptr] = (current * 0.54 + ring[nextPtr] * 0.46) * damping;
      ptr = nextPtr;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'peaking';
    bodyFilter.frequency.value = 420;
    bodyFilter.Q.value = 1.4;
    bodyFilter.gain.value = 3.2;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(bodyFilter);
    bodyFilter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  /** 空灵洞箫泛音 */
  private playXiaoFlute(freqHz: number, durSec: number, peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * 0.985, now);
    osc.frequency.linearRampToValueAtTime(freqHz, now + 0.18);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  /** 中国大鼓低频下潜鼓声 */
  private playWarDrum(startHz: number, durSec: number, peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + durSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec + 0.03);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.04);
  }

  /** 清脆堂鼓鼓边/木鱼梆子节拍声 */
  private playWoodClap(peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.04);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** 青铜编钟/警钟金属泛音 */
  private playBellTone(freqHz: number, durSec: number, peak: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const ratio of [1, 2.41]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqHz * ratio, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(ratio === 1 ? peak : peak * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durSec / ratio);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durSec / ratio + 0.02);
    }
  }

  /** v5.0 统一 10 类战斗打击音效（带并发节流防刺耳） */
  playCombatSfx(kind: CombatSfxKind): void {
    if (this.muted) return;
    const minCd =
      kind === 'sword' || kind === 'mob_kill'
        ? 85
        : kind === 'melee_clash' || kind === 'ice'
          ? 110
          : kind === 'fire' || kind === 'thunder'
            ? 125
            : 220;
    if (!this.canPlayThrottled(kind, minCd)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (kind) {
      case 'sword': {
        // 凛冽飞剑铮鸣破空
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1480, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.075, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.08);
        break;
      }
      case 'fire': {
        // 烈焰爆燃轰鸣
        this.playWarDrum(165, 0.16, 0.14);
        break;
      }
      case 'thunder': {
        // 紫霄落雷脆响
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 680;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }
      case 'ice': {
        // 寒冰凝晶碎裂清音
        this.playBellTone(1318.5, 0.16, 0.065);
        break;
      }
      case 'melee_clash': {
        // 刀盾交锋金铁铿锵声（对标赵云长枪破甲声！）
        this.playBellTone(1046.5, 0.12, 0.085);
        this.playWarDrum(140, 0.08, 0.09);
        break;
      }
      case 'mob_kill': {
        // 斩杀妖兽轻快玉碎波普音
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(960, now + 0.055);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.065);
        break;
      }
      case 'trap_boom': {
        // 丹火桶 / 断龙落石闸轰天巨响
        this.playWarDrum(190, 0.34, 0.28);
        setTimeout(() => this.playWarDrum(110, 0.28, 0.22), 55);
        break;
      }
      case 'boss_horn': {
        // Boss 登场震天号角与急鼓三连击
        this.playWarDrum(150, 0.28, 0.26);
        setTimeout(() => this.playWarDrum(150, 0.28, 0.26), 140);
        setTimeout(() => this.playBellTone(293.66, 0.75, 0.16), 260);
        break;
      }
      case 'furnace_hit': {
        // 丹炉受袭沉重护山警钟
        this.playBellTone(392.0, 0.45, 0.16);
        this.playWarDrum(120, 0.2, 0.18);
        break;
      }
      case 'victory': {
        // 破关凯旋编钟五声上行
        [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
          setTimeout(() => this.playBellTone(hz, 0.55, 0.09), idx * 70);
        });
        break;
      }
    }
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
    this.playGuzhengPluck(baseFreq, 0.9, 0.25);

    if (isFusion) {
      setTimeout(() => this.playGuzhengPluck(baseFreq * 1.5, 1.05, 0.21), 75);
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
    this.playWarDrum(135, 0.4, 0.32);
    const gliss = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    gliss.forEach((hz, idx) => {
      setTimeout(() => this.playGuzhengPluck(hz, 0.95, 0.15), idx * 38);
    });
  }

  /** 按钮轻击音 */
  playClick(): void {
    this.playGuzhengPluck(783.99, 0.3, 0.11);
  }
}
