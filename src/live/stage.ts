import { arrBars, BAR_STEPS, songMoved, songNext } from '../arrangement';
import type { ArrBlock, ArrLoop } from '../model';

/**
 * What the Board (Visuals) does to a song while it plays: goes to another part on the bar line, keeps one part going round,
 * leaves the lows out. It lives as long as the playing does and is never written into the project.
 */
export class Stage {
  /** the part to go to at the next bar */
  jump: ArrLoop | null = null;
  /** the part that goes round, instead of the song's own loop */
  hold: ArrLoop | null = null;
  /** kick and bass are silent */
  lowsOut = false;

  /** The song is played from somewhere else, or is not what plays any more. */
  leaveSong() { this.jump = this.hold = null; }
  clear() { this.leaveSong(); this.lowsOut = false; }

  /** The step to play when the song has come to `pos`. A held part moves along with a jump. */
  at(arr: ArrBlock[], pos: number): number {
    const end = arrBars(arr);
    if (this.jump && this.jump.start >= end) this.jump = null;
    if (this.hold && this.hold.start >= end) this.hold = null;
    if (this.jump && pos % BAR_STEPS === 0) {
      pos = this.jump.start * BAR_STEPS;
      if (this.hold) this.hold = this.jump;
      this.jump = null;
    }
    return this.hold ? songMoved(arr, this.hold, pos) : pos;
  }

  next(arr: ArrBlock[], loop: ArrLoop | null | undefined, pos: number): number {
    return songNext(arr, this.hold ?? loop, pos);
  }
}
