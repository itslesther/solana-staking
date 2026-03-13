import { getFormattedTokenAmount } from './token'
const anchor = require('@coral-xyz/anchor')

export const PROJECT_DIRECTORY = ''

export const TARS_TOKEN_DECIMALS = 9

// Test parameters
export const minStakeAmount = getFormattedTokenAmount(2, TARS_TOKEN_DECIMALS)

export const oneMonthApy = new anchor.BN(15) // 15%
export const sixMonthsApy = new anchor.BN(20) // 20%
export const oneYearApy = new anchor.BN(30) // 30%
export const penaltyRate = new anchor.BN(10) // 10%
export const baseApy = new anchor.BN(10) // 10%

export const minCommunityWeightToCreateProposal = new anchor.BN(1000)
export const votingBaseTime = new anchor.BN(1000) // 1000 seconds
export const requiredSignatoriesCount = new anchor.BN(1)
export const communityProposalCreationEnabled = false
export const minVoteThreshold = new anchor.BN(1000)
export const minProposalVoters = new anchor.BN(2)
export const minVetoVotes = new anchor.BN(1)

// Lock Periods
export enum LockPeriod {
  ThirtyDays,
  SixtyDays,
  NinetyDays,
  SixMonths,
  OneYear,
}

export const TARS_PROGRAM_ID = 'mgUvaoK1AyBpbnXm2tsfbfawroWSDPvwGSvQaGFW22y'

export const SECONDS_IN_A_DAY = 86400

export const GLOBAL_CONFIG_AUTHORITY = 'HgTmWhoQQJvpC2nALR7zg63vPddYCypPYR2eat4spwW6'

export const GLOBAL_CONFIG_AUTHORITY_SECRET_KEY = Uint8Array.from([
  100, 128, 223, 131, 234, 135, 231, 112, 132, 136, 249, 129, 78, 75, 212, 248, 207, 21, 104, 155,
  157, 112, 218, 187, 72, 243, 60, 58, 69, 222, 237, 33, 247, 214, 232, 142, 194, 53, 46, 162, 22,
  213, 246, 196, 30, 47, 37, 118, 66, 158, 84, 52, 158, 41, 251, 44, 64, 123, 227, 168, 193, 116,
  247, 199,
]) // HgTmWhoQQJvpC2nALR7zg63vPddYCypPYR2eat4spwW6

export const TARS_TOKEN_SECRET_KEY = Uint8Array.from([
  175, 50, 217, 83, 11, 169, 29, 247, 88, 124, 70, 71, 53, 5, 178, 68, 7, 0, 7, 205, 60, 105, 61,
  120, 67, 116, 77, 60, 227, 112, 201, 179, 115, 213, 121, 29, 69, 88, 139, 191, 172, 204, 190, 0,
  55, 130, 53, 218, 210, 39, 246, 141, 81, 81, 144, 129, 198, 95, 190, 2, 158, 134, 41, 248,
]) // 8oAgZ35MwoRga1LqCfBd7UqwP7MHD5RZbSicVXNnnTXD

export enum ProposalState {
  draft = 'draft',
  signingOff = 'signingOff',
  voting = 'voting',
  succeeded = 'succeeded',
  executing = 'executing',
  completed = 'completed',
  cancelled = 'cancelled',
  defeated = 'defeated',
  executingWithErrors = 'executingWithErrors',
  vetoed = 'vetoed',
}

export const VOTE_RECORD_TAG = 'vote-record'
