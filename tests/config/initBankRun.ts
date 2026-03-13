import * as anchor from '@coral-xyz/anchor'
import { BanksClient } from 'solana-bankrun'
import {
  createAccountBankRun,
  createMintBankRun,
  minStakeAmount,
  mintToBankRun,
  oneMonthApy,
  oneYearApy,
  baseApy,
  sixMonthsApy,
  TARS_TOKEN_DECIMALS,
  penaltyRate,
} from '../utils'
import { getGlobalConfigPDA, getStakingPoolPDA } from './accounts'
import { Program } from '@coral-xyz/anchor'
import { TarsStaking } from '../../target/types/tars_staking'
import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { BankrunProvider } from 'anchor-bankrun'
import { web3 } from '@coral-xyz/anchor'
const { Keypair } = web3

export interface InitializeTarsStakingBankRun {
  tokenCreated: PublicKey
  globalConfigCreated: PublicKey
  stakingPoolCreated: PublicKey
  stakingPoolAtaCreated: PublicKey
  rewardPoolAtaCreated: PublicKey
  globalConfigBumpCreated: number
}

/**
 * Initializes the Tars Staking program
 * @param client - The banks client
 * @param provider - The bankrun provider
 * @param globalAuthority - The global authority
 * @param tarsStakingId - The tars staking id
 * @param tarsProgram - The tars staking program
 * @param tarsToken - The tars token
 * @returns The initialize tars staking bank run
 */
export const initTarsStakingBankRun = async (
  client: BanksClient,
  provider: BankrunProvider,
  globalAuthority: web3.Keypair,
  tarsStakingId: any,
  tarsProgram: Program<TarsStaking>,
  tarsToken: web3.Keypair,
): Promise<InitializeTarsStakingBankRun> => {
  // 1. Create token
  const mint = await createMintBankRun(
    client,
    provider.wallet.payer,
    tarsToken.publicKey,
    provider.publicKey,
    TARS_TOKEN_DECIMALS,
    tarsToken,
  )

  // 2. Get global config PDA
  const globalConfigPda = await getGlobalConfigPDA(tarsStakingId)

  // Create global config

  await tarsProgram.methods
    .createGlobalConfig(minStakeAmount, oneMonthApy, sixMonthsApy, oneYearApy, baseApy, penaltyRate)
    .accountsStrict({
      authority: globalAuthority.publicKey,
      globalConfig: globalConfigPda[0],
      systemProgram: SystemProgram.programId,
    })
    .signers([globalAuthority])
    .rpc()

  // 3. Create staking pool ATA
  const stakingPoolAta = await createAccountBankRun(
    client,
    provider.wallet.payer,
    mint,
    globalConfigPda[0],
  )

  // 4. Get Staking pool PDA
  const stakingPoolPda = await getStakingPoolPDA(tarsStakingId, mint)

  // 5. Create reward pool ATA
  const rewardPoolAta = await createAccountBankRun(
    client,
    provider.wallet.payer,
    mint,
    stakingPoolPda[0],
  )

  // Create staking pool
  await tarsProgram.methods
    .createStakingPool()
    .accountsStrict({
      authority: globalAuthority.publicKey,
      stakingPool: stakingPoolPda[0],
      mint,
      stakingPoolAta: stakingPoolAta,
      rewardPoolAta: rewardPoolAta,
      globalConfig: globalConfigPda[0],
      systemProgram: SystemProgram.programId,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .signers([globalAuthority])
    .rpc()

  // Mint tokens to reward pool
  await mintToBankRun(
    client,
    provider.wallet.payer,
    mint,
    rewardPoolAta,
    tarsToken,
    BigInt(1000000 * 10 ** TARS_TOKEN_DECIMALS),
  )

  return {
    tokenCreated: mint,
    globalConfigCreated: globalConfigPda[0],
    stakingPoolCreated: stakingPoolPda[0],
    stakingPoolAtaCreated: stakingPoolAta,
    rewardPoolAtaCreated: rewardPoolAta,
    globalConfigBumpCreated: globalConfigPda[1],
  }
}
