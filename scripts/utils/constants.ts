import { LAMPORTS_PER_SOL } from '@solana/web3.js'
const anchor = require('@coral-xyz/anchor')

export const PROJECT_DIRECTORY = ''

// Test parameters
export const minStakeAmount = new anchor.BN(1 * LAMPORTS_PER_SOL) // 1 SOL
export const maxStakeAmount = new anchor.BN(100 * LAMPORTS_PER_SOL) // 100 SOL

export const oneMonthApy = new anchor.BN(1500) // 15%
export const sixMonthsApy = new anchor.BN(2000) // 20%
export const oneYearApy = new anchor.BN(3000) // 30%

// Lock Periods
export enum LockPeriod {
  ThirtyDays,
  SixtyDays,
  NinetyDays,
}

// Global Config
export const GLOBAL_CONFIG_SEED = 'global-config'

// Staking Pool
export const STAKING_POOL_SEED = 'stake-pool'

// Staker
export const STAKER_SEED = 'staker'

// Stake Deposit Receipt
export const STAKE_DEPOSIT_RECEIPT_TAG = 'stake-deposit-receipt'

// Governance
export const GOVERNANCE_CONFIG_SEED = 'governance-config'
