import { Keypair, PublicKey } from '@solana/web3.js'

import {
  GLOBAL_CONFIG_SEED,
  GOVERNANCE_CONFIG_SEED,
  STAKE_DEPOSIT_RECEIPT_TAG,
  STAKING_POOL_SEED,
} from './constants'
import { Provider } from '@coral-xyz/anchor'
import { getOrCreateAssociatedTokenAccount } from '@solana/spl-token'

export const getGlobalConfigPDA = async (programId: PublicKey) => {
  const globalConfigPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(GLOBAL_CONFIG_SEED)],
    programId,
  )

  return globalConfigPDA
}

export const createTokenAccount = async ({
  provider,
  mintPublicKey,
  to,
  payer,
  allowOffCurve = false,
}: {
  provider: Provider
  mintPublicKey: PublicKey
  to: PublicKey
  payer: Keypair
  allowOffCurve?: boolean
}) => {
  try {
    return await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mintPublicKey,
      to,
      allowOffCurve,
    )
  } catch (error) {
    throw error
  }
}

export const getStakingPoolPDA = async (programId: PublicKey, stakeToken: PublicKey) => {
  const stakingPoolPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(STAKING_POOL_SEED), stakeToken.toBuffer()],
    programId,
  )

  return stakingPoolPDA
}

export const getStakeDepositReceiptPDA = async (
  programId: PublicKey,
  staker: PublicKey,
  stakingPool: PublicKey,
  nonce: number,
) => {
  const stakeDepositReceiptPDA = PublicKey.findProgramAddressSync(
    [
      Buffer.from(STAKE_DEPOSIT_RECEIPT_TAG),
      staker.toBuffer(),
      stakingPool.toBuffer(),
      Buffer.from(nonce.toString(16).padStart(16, '0'), 'hex'), // Convert u64 nonce to bytes
    ],
    programId,
  )

  return stakeDepositReceiptPDA
}

export const getStakerPDA = async (
  programId: PublicKey,
  user: PublicKey,
  stakingPool: PublicKey,
) => {
  const stakerPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(STAKE_DEPOSIT_RECEIPT_TAG), user.toBuffer(), stakingPool.toBuffer()],
    programId,
  )

  return stakerPDA
}

export const getGovernanceConfigPDA = async (
  programId: PublicKey,
  governanceAuthority: PublicKey,
) => {
  const governanceConfigPDA = PublicKey.findProgramAddressSync(
    [
      Buffer.from(GLOBAL_CONFIG_SEED),
      Buffer.from(GOVERNANCE_CONFIG_SEED),
      governanceAuthority.toBuffer(),
    ],
    programId,
  )

  return governanceConfigPDA
}
