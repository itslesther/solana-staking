import { Clock, ProgramTestContext } from 'solana-bankrun'

/**
 * Advances the time to a given timestamp
 * @param context - The program test context
 * @param clock - The clock
 * @param timestamp - The timestamp
 */
export const advanceTimeTo = (context: ProgramTestContext, clock: Clock, timestamp: bigint) => {
  context.setClock(
    new Clock(
      clock.slot,
      clock.epochStartTimestamp,
      clock.epoch,
      clock.leaderScheduleEpoch,
      timestamp,
    ),
  )
}
