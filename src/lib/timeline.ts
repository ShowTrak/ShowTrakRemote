// Status-timeline bucketing.
//
// The desktop draws a client's recent history as a fixed row of blocks covering
// the past hour: sixty blocks of one minute each, coloured by the WORST state
// seen inside that minute. This is that arithmetic, reproduced exactly (see
// ShowTrakServer's monitoring.ts BuildStatusBlocksFromSamples).
//
// It matters that the two agree on the window rather than each drawing "the
// last N samples". A phone and a desk showing the same client have to put the
// same event at the same position, or comparing them means comparing two
// timelines with different, unstated scales — and the operator has no way to
// tell. A fixed window also means a gap in sampling reads as a GAP (grey)
// rather than silently closing up.
//
// Pure, so it can be tested without a renderer.

/** The window every timeline covers. The desktop's MONITOR_HISTORY_WINDOW_MS. */
export const HISTORY_WINDOW_MS = 60 * 60 * 1000;

/** Blocks across that window. The desktop's MONITOR_HISTORY_BLOCK_COUNT. */
export const HISTORY_BLOCK_COUNT = 60;

/** The states a block can carry, worst last. */
export type BlockState = 'IDLE' | 'ONLINE' | 'DEGRADED' | 'OFFLINE';

/** Severity order, so a minute containing one outage reads as an outage. */
const SEVERITY: Record<Exclude<BlockState, 'IDLE'>, number> = {
  ONLINE: 0,
  DEGRADED: 1,
  OFFLINE: 2,
};

export interface TimelineSample {
  ts: number;
  online: boolean;
  degraded: boolean;
  latencyMs?: number | null;
}

export interface StatusBlock {
  start: number;
  end: number;
  state: BlockState;
  /** Samples that landed in this block. Zero means no data, not "healthy". */
  count: number;
}

function StateOf(sample: TimelineSample): Exclude<BlockState, 'IDLE'> {
  if (!sample.online) return 'OFFLINE';
  return sample.degraded ? 'DEGRADED' : 'ONLINE';
}

/**
 * Bucket samples into the fixed hour window ending at `now`.
 *
 * Always returns exactly HISTORY_BLOCK_COUNT blocks. A block with no samples
 * stays IDLE — grey, meaning "nothing was recorded", which is a different claim
 * from green and has to look different. Collapsing empty blocks into whatever
 * came before them is the one thing that would make this strip lie.
 */
export function BuildStatusBlocks(
  samples: readonly TimelineSample[],
  now: number = Date.now()
): StatusBlock[] {
  const WindowStart = now - HISTORY_WINDOW_MS;
  const BlockMs = HISTORY_WINDOW_MS / HISTORY_BLOCK_COUNT;

  const Blocks: StatusBlock[] = [];
  for (let Index = 0; Index < HISTORY_BLOCK_COUNT; Index += 1) {
    Blocks.push({
      start: WindowStart + Index * BlockMs,
      end: WindowStart + (Index + 1) * BlockMs,
      state: 'IDLE',
      count: 0,
    });
  }

  // Indexed rather than scanned per block: a busy client can carry a few
  // thousand samples, and sixty passes over all of them on every re-render is
  // work a phone can feel.
  for (const Sample of samples) {
    const Ts = Number(Sample?.ts);
    if (!Number.isFinite(Ts) || Ts < WindowStart || Ts >= now) continue;
    const Block = Blocks[Math.floor((Ts - WindowStart) / BlockMs)];
    if (!Block) continue;

    const State = StateOf(Sample);
    // First sample in the block always sets it; after that only a worse one
    // does. An empty block has no severity to compare against, which is why the
    // count is checked rather than the state.
    const Beats =
      Block.count === 0 || SEVERITY[State] > SEVERITY[Block.state as Exclude<BlockState, 'IDLE'>];
    if (Beats) Block.state = State;
    Block.count += 1;
  }

  return Blocks;
}

/**
 * The live state to show beside a timeline, from the entity's current record.
 *
 * Separate from the blocks because they answer different questions: the blocks
 * say what has been happening, this says what is true right now. An entity that
 * has been up for the whole hour and dropped ten seconds ago has a solid green
 * strip and a red card, and both are correct.
 */
export function LiveState(entity: {
  Online?: boolean;
  Degraded?: boolean;
}): Exclude<BlockState, 'IDLE'> {
  if (!entity.Online) return 'OFFLINE';
  return entity.Degraded ? 'DEGRADED' : 'ONLINE';
}
