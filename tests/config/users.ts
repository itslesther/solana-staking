import * as anchor from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { STAKER_SEED } from '../utils/seeds'
import { airdropSol } from '../utils/utils'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'

/**
 * @dev Get staker pda.
 * @param programId
 * @param user
 * @param stakingPool
 * @returns
 */
export const getStakerPDA = async (
  programId: PublicKey,
  user: PublicKey,
  stakingPool: PublicKey,
) => {
  const stakerPDA = PublicKey.findProgramAddressSync(
    [Buffer.from(STAKER_SEED), user.toBuffer(), stakingPool.toBuffer()],
    programId,
  )

  return stakerPDA
}

export const createUser = async (provider: anchor.AnchorProvider) => {
  const user = Keypair.generate()
  await airdropSol(provider, user.publicKey)
  return user
}

export const stakeTokens = async (
  program: anchor.Program,
  user: Keypair,
  stakingPool: PublicKey,
  stakeToken: PublicKey,
  stakerPda: PublicKey,
  stakeDepositReceipt: PublicKey,
  stakeAmount: anchor.BN,
  userTokenAccount: PublicKey,
  userStakeTokenAccount: PublicKey,
  globalConfig: PublicKey,
): Promise<void> => {
  // Stake tokens in staking pool
  try {
    await program.methods
      .stake(stakeAmount, { oneDay: {} })
      .accounts({
        user: user.publicKey,
        staker: stakerPda,
        stakeTokenMint: stakeToken,
        userAta: userTokenAccount,
        userStakeTokenAccount: userStakeTokenAccount,
        stakeDepositReceipt: stakeDepositReceipt,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user])
      .rpc()
  } catch (error) {
    if (error instanceof anchor.AnchorError) {
      console.error('Anchor Error:', error.error.errorCode)
      console.error('Error Program:', error.program)
      console.error('Error Logs:', error.logs)
    } else {
      console.error('Unexpected error:', error)
    }
    throw error
  }
}
