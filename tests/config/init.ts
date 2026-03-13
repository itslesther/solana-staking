import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'

import * as anchor from '@coral-xyz/anchor'
import { TarsStaking } from '../../target/types/tars_staking'
import { Program } from '@coral-xyz/anchor'
import { createTokenAccount, getGlobalConfigPDA, getStakingPoolPDA } from './accounts'
import { minStakeAmount, oneMonthApy, sixMonthsApy, oneYearApy, mintTokens } from '../utils'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'

export interface InitializeTarsStakingProgram {
  authority: PublicKey
  globalConfig: PublicKey
  poolToken: PublicKey
  rewardPool: PublicKey
  stakingPool: PublicKey
  poolTokenAta: PublicKey
  rewardPoolAta: PublicKey
}

export interface InitializeUser {}

/**
 * Initialize the Tars Staking program
 * @dev
 */
export const initTarsStaking = async (
  provider: anchor.AnchorProvider,
  authority: anchor.Wallet,
  poolToken: anchor.web3.PublicKey,
  penaltyRate: anchor.BN,
) => {
  const program = anchor.workspace.TarsStaking as Program<TarsStaking>

  const globalConfigPda = await getGlobalConfigPDA(program.programId)
  const globalConfig = globalConfigPda[0]

  const stakingPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: poolToken,
    to: globalConfig,
    allowOffCurve: true,
  })

  await program.methods
    .createGlobalConfig(poolToken, minStakeAmount, oneMonthApy, sixMonthsApy, oneYearApy)
    .accounts({
      authority: authority.publicKey,
      globalConfig: globalConfigPda[0],
      systemProgram: SystemProgram.programId,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .signers([authority.payer])
    .rpc()

  // Create staking pool
  const stakingPoolPda = await getStakingPoolPDA(program.programId, poolToken)

  const rewardPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: poolToken,
    to: stakingPoolPda[0],
    allowOffCurve: true,
  })

  await program.methods
    .createStakingPool(penaltyRate)
    .accounts({
      authority: authority.publicKey,
      stakingPool: stakingPoolPda[0],
      mint: poolToken,
      stakingPoolAta: stakingPoolAta.address,
      rewardPoolAta: rewardPoolAta.address,
      globalConfig: globalConfig,
      systemProgram: SystemProgram.programId,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .signers([authority.payer])
    .rpc()

  // Send tokens to reward pool

  // Mint tokens to reward pool
  await mintTokens(
    provider.connection,
    authority.payer,
    poolToken,
    rewardPoolAta.address,
    authority.payer,
    10000000000000000,
  )

  return {
    authority: authority.publicKey,
    globalConfig: globalConfigPda[0],
    poolToken: poolToken,
    stakingPoolAta: stakingPoolAta.address,
    rewardPoolAta: rewardPoolAta.address,
    stakingPool: stakingPoolPda[0],
  }
}
