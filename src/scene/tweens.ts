export const ease = (t: number) => t * t * (3 - 2 * t);
/** Overshoots a little, for things that pop into place. */
export const pop = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

interface Tween { start: number; length: number; step: (t: number) => void; done?: () => void }

/** A list of timed steps. Times are in seconds from the moment they are added. */
export class Tweens {
  private items: Tween[] = [];
  private now = 0;

  get busy() { return this.items.length > 0; }

  add(delay: number, length: number, step: (t: number) => void, done?: () => void) {
    this.items.push({ start: this.now + delay, length, step, done });
  }

  tick(dt: number) {
    this.now += dt;
    const due = this.items;
    this.items = [];
    for (const item of due) {
      const t = item.length ? (this.now - item.start) / item.length : this.now >= item.start ? 1 : -1;
      if (t >= 0) item.step(Math.min(t, 1));
      if (t >= 1) item.done?.();
      else this.items.push(item);
    }
  }

  /** Jumps to the end of everything, in order. */
  finish() {
    const rest = this.items.sort((a, b) => a.start + a.length - b.start - b.length);
    this.items = [];
    for (const item of rest) {
      item.step(1);
      item.done?.();
    }
  }
}
