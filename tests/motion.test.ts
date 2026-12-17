import { describe, expect, it } from 'vitest';
import { Motion } from '../src/motion';
import { WEAPONS } from '../src/config';

describe('第一人称镜头与步态', () => {
  function after(fps: number, time: number) {
    const m = new Motion();
    m.fire(WEAPONS.sniper.recoil);
    for (let i = 0; i < fps * time; i++) m.update(1 / fps, 5, 0, 0, true, false, true);
    return m;
  }
  it('后坐抬升后回正，瞄准收束不受帧率影响', () => {
    const a = after(60, 0.1),
      b = after(120, 0.1);
    expect(a.climb).toBeGreaterThan(0.04);
    expect(a.climb).toBeCloseTo(b.climb, 8);
    expect(a.aim).toBeCloseTo(b.aim, 8);
    expect(after(60, 1).climb).toBeCloseTo(0, 5);
  });
  it('在空中和原地不触发脚步，落地只触发一次缓冲', () => {
    const m = new Motion();
    for (let i = 0; i < 60; i++) {
      m.update(1 / 120, 8, 0, -2, false, true, false);
      expect(m.step).toBe(false);
    }
    m.update(1 / 120, 0, 0, 0, true, false, false);
    expect(m.landed).toBe(true);
    expect(m.impact).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) {
      m.update(1 / 120, 0, 0, 0, true, false, false);
      expect(m.step || m.landed).toBe(false);
    }
    expect(m.impact).toBeLessThan(0.001);
  });
  it('重生清空开镜、后坐及奔跑惯性', () => {
    const m = after(60, 0.1);
    m.update(0.02, 8, 4, 0, true, true, false);
    m.reset();
    expect(m).toEqual(new Motion());
  });
});
