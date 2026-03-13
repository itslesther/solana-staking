import { Keypair, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js'

import {
  airdropSol,
  GLOBAL_CONFIG_SEED,
  GOVERNANCE_PROPOSAL_TAG,
  GOVERNANCE_PROPOSAL_TRANSACTION_TAG,
  SIGNATORY_RECORD_TAG,
  STAKE_DEPOSIT_RECEIPT_TAG,
  STAKING_POOL_SEED,
  VOTE_RECORD_TAG,
} from '../utils'
import { Provider } from '@coral-xyz/anchor'
import { Account, getOrCreateAssociatedTokenAccount } from '@solana/spl-token'
import { GOVERNANCE_CONFIG_SEED } from '../../scripts/utils/constants'

/**
 * Gets the global config pda
 * @param programId - The program id
 * @returns The global config pda
 */
export const getGlobalConfigPDA = async (programId: PublicKey) => {
  const globalConfigPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(GLOBAL_CONFIG_SEED)],
    programId,
  )

  return globalConfigPDA
}

/**
 * Creates a token account
 * @param provider - The provider
 * @param mintPublicKey - The mint public key
 * @param to - The to public key
 * @param allowOffCurve - The allow off curve
 * @returns The token account
 */
export const createTokenAccount = async ({
  provider,
  mintPublicKey,
  to,
  allowOffCurve = false,
}: {
  provider: Provider
  mintPublicKey: PublicKey
  to: PublicKey
  allowOffCurve?: boolean
}): Promise<Account> => {
  try {
    const payer = Keypair.generate()
    await airdropSol(provider, payer.publicKey, LAMPORTS_PER_SOL)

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

/**
 * Gets the staking pool pda
 * @param programId - The program id
 * @param stakeToken - The stake token public key
 * @returns The staking pool pda
 */
export const getStakingPoolPDA = async (programId: PublicKey, stakeToken: PublicKey) => {
  const stakingPoolPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(STAKING_POOL_SEED), stakeToken.toBuffer()],
    programId,
  )

  return stakingPoolPDA
}

/**
 * Gets the stake deposit receipt pda
 * @param programId - The program id
 * @param staker - The staker public key
 * @param stakingPool - The staking pool public key
 * @param nonce - The nonce
 * @returns The stake deposit receipt pda
 */
export const getStakeDepositReceiptPDA = async (
  programId: PublicKey,
  staker: PublicKey,
  stakingPool: PublicKey,
  nonce: number,
) => {
  // Convert number to 8-byte Buffer in little-endian
  const nonceBuffer = Buffer.alloc(8)
  nonceBuffer.writeBigUInt64LE(BigInt(nonce))

  const stakeDepositReceiptPDA = PublicKey.findProgramAddressSync(
    [
      Buffer.from(STAKE_DEPOSIT_RECEIPT_TAG),
      staker.toBuffer(),
      stakingPool.toBuffer(),
      nonceBuffer,
    ],
    programId,
  )

  return stakeDepositReceiptPDA
}

/**
 * Gets the governance config pda
 * @param programId - The program id
 * @returns The governance config pda
 */
export const getGovernanceConfigPDA = async (programId: PublicKey) => {
  const governanceConfigPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(GLOBAL_CONFIG_SEED), Buffer.from(GOVERNANCE_CONFIG_SEED)],
    programId,
  )

  return governanceConfigPDA
}

/**
 * Gets the governance proposal pda
 * @param programId - The program id
 * @param user - The user public key
 * @param proposalIndex - The proposal index
 * @returns The governance proposal pda
 */
export const getGovernanceProposalPDA = async (programId: PublicKey, proposalIndex: number) => {
  const proposalIndexBuffer = Buffer.alloc(8)
  proposalIndexBuffer.writeBigUInt64LE(BigInt(proposalIndex))

  const governanceProposalPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(GOVERNANCE_PROPOSAL_TAG), proposalIndexBuffer],
    programId,
  )

  return governanceProposalPDA
}

/**
 * Gets the governance proposal transaction pda
 * @param programId - The program id
 * @param proposal - The proposal public key
 * @param instructionIndex - The instruction index
 * @returns The governance proposal transaction pda
 */
export const getGovernanceProposalTransactionPDA = async (
  programId: PublicKey,
  proposal: PublicKey,
  instructionCount: number,
) => {
  // NOTE THAT BECAUSE THE INSTRUCTION COUNT IS A U8, WE NEED TO CONVERT IT TO A BUFFER AND USE WRITEUINT8
  const instructionCountBuffer = Buffer.alloc(1)
  instructionCountBuffer.writeUInt8(instructionCount)

  const governanceProposalTransactionPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(GOVERNANCE_PROPOSAL_TRANSACTION_TAG), proposal.toBuffer(), instructionCountBuffer],
    programId,
  )

  return governanceProposalTransactionPDA
}

/**
 * Gets the signatory record pda
 * @param programId - The program id
 * @param user - The user public key
 * @param proposal - The proposal public key
 * @returns The signatory record pda
 */
export const getSignatoryRecordPDA = async (
  programId: PublicKey,
  user: PublicKey,
  proposal: PublicKey,
) => {
  const signatoryRecordPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(SIGNATORY_RECORD_TAG), user.toBuffer(), proposal.toBuffer()],
    programId,
  )

  return signatoryRecordPDA
}

export const getVoteRecordPDA = async (
  programId: PublicKey,
  user: PublicKey,
  proposal: PublicKey,
) => {
  const voteRecordPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(VOTE_RECORD_TAG), user.toBuffer(), proposal.toBuffer()],
    programId,
  )

  return voteRecordPDA
}
