import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, Clock, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  createAccountBankRun,
  getAccountBankRun,
  getFormattedTokenAmount,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  mintToBankRun,
  TARS_PROGRAM_ID,
  TARS_TOKEN_DECIMALS,
  TARS_TOKEN_SECRET_KEY,
} from './utils'
import { getStakeDepositReceiptPDA } from './config/accounts'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { getStakerPDA } from './config/users'
import { expect } from 'chai'
import { initTarsStakingBankRun } from './config/initBankRun'
const IDL = require('../target/idl/tars_staking.json')

describe('Close program and claim', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()

  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  // Token
  let token: PublicKey

  // Global Authority
  let globalAuthority: Keypair = Keypair.fromSecretKey(GLOBAL_CONFIG_AUTHORITY_SECRET_KEY)
  const tarsToken: Keypair = Keypair.fromSecretKey(TARS_TOKEN_SECRET_KEY)

  // Program
  let tarsStakingId: PublicKey
  let tarsProgram: Program<TarsStaking>
  let globalConfig: PublicKey
  let stakingPoolAta: PublicKey
  let rewardPoolAta: PublicKey
  let stakingPool: PublicKey
  let globalConfigBump: number

  before(async () => {
    context = await startAnchor(
      '.',
      [],
      [
        {
          address: user.publicKey,
          info: {
            lamports: 1_000_000_000, // 1 SOL equivalent
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
        {
          address: globalAuthority.publicKey,
          info: {
            lamports: 1_000_000_000, // 1 SOL equivalent
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
      ],
    )
    client = context.banksClient

    provider = new BankrunProvider(context)

    anchor.setProvider(provider)

    tarsStakingId = new PublicKey(TARS_PROGRAM_ID)
    tarsProgram = new Program<TarsStaking>(IDL, provider)

    const {
      tokenCreated,
      globalConfigCreated,
      stakingPoolCreated,
      stakingPoolAtaCreated,
      rewardPoolAtaCreated,
      globalConfigBumpCreated,
    } = await initTarsStakingBankRun(
      client,
      provider,
      globalAuthority,
      tarsStakingId,
      tarsProgram,
      tarsToken,
    )

    token = tokenCreated
    globalConfig = globalConfigCreated
    stakingPool = stakingPoolCreated
    stakingPoolAta = stakingPoolAtaCreated
    rewardPoolAta = rewardPoolAtaCreated
    globalConfigBump = globalConfigBumpCreated

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )

    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      1000 * 10 ** TARS_TOKEN_DECIMALS,
    )
  })

  it('Close program at middle of the stake period, then advance to end stake time and claim and end stake for user 1', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accounts({
        user: user.publicKey,
        staker: staker,
        stakeTokenMint: token,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const initialStakerState = await tarsProgram.account.staker.fetch(staker)
    const initialStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)

    const endStakeTime = fetchedStakeDepositReceipt.endTime
    const midStakeTime =
      BigInt(fetchedStakeDepositReceipt.startTime.toNumber() + endStakeTime.toNumber()) / BigInt(2)

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        midStakeTime,
      ),
    )

    await tarsProgram.methods
      .closeProgram()
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    // INCREASE TIME TO END DEPOSIT STAKE
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    /**
     * SCENARIO DESCRIPTION
     * User will collect try to claim rewards but due to the fact that program has ended exactly
     * The user will not be allowed to stake anymore.
     * The user will not have a penalty because he is unstaking but the program already ended.
     * No matter that the time is after end stake time, the user will only collect rewards up to the point of the program end.
     */

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
        .accounts({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          tokenProgram: TOKEN_PROGRAM_ID,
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

    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const userFinalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')

    expect(userFinalStakerState.totalStaked.toString()).to.equal('0')
    expect(userFinalStakerState.activeDeposits.toString()).to.equal('0')
    expect(userFinalStakerState.nonce.toString()).to.equal('1')
    /**
     * CALCULATION BREAKDOWN
     * AMOUNT: 10000000000
     *
     * TIME PASSED: 15
     * APY = 15%
     *
     * REWARD: 10000000000 * 15 * 15 / (100 * 365) = 61643835
     *
     */
    expect(userFinalStakerState.totalClaimedRewards.toString()).to.equal('61643835')

    expect(BigInt(userFinalTokenAccount.amount) > BigInt(userInitialTokenAccount.amount)).to.be.true
  })
})
