import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, Clock, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  advanceTimeTo,
  baseApy,
  createAccountBankRun,
  createMintBankRun,
  getAccountBankRun,
  getFormattedTokenAmount,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  minStakeAmount,
  mintToBankRun,
  oneMonthApy,
  oneYearApy,
  penaltyRate,
  SECONDS_IN_A_DAY,
  sixMonthsApy,
  TARS_PROGRAM_ID,
  TARS_TOKEN_DECIMALS,
  TARS_TOKEN_SECRET_KEY,
} from './utils'
import { getGlobalConfigPDA, getStakeDepositReceiptPDA, getStakingPoolPDA } from './config/accounts'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { getStakerPDA } from './config/users'
import { expect } from 'chai'
import { initTarsStakingBankRun } from './config/initBankRun'
const IDL = require('../target/idl/tars_staking.json')

describe('Claim', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // User2
  let user2: Keypair = Keypair.generate()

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
          address: user2.publicKey,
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

    const mint = await createMintBankRun(
      client,
      provider.wallet.payer,
      provider.publicKey,
      provider.publicKey,
      TARS_TOKEN_DECIMALS,
      tarsToken,
    )

    token = mint

    const globalConfigPda = await getGlobalConfigPDA(tarsStakingId)
    globalConfig = globalConfigPda[0]

    const acc1 = await createAccountBankRun(client, provider.wallet.payer, mint, globalConfig)
    stakingPoolAta = (await getAccountBankRun(client, acc1)).address

    await tarsProgram.methods
      .createGlobalConfig(
        minStakeAmount,
        oneMonthApy,
        sixMonthsApy,
        oneYearApy,
        baseApy,
        penaltyRate,
      )
      .accountsStrict({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
      })
      .signers([globalAuthority])
      .rpc()

    const stakingPoolPda = await getStakingPoolPDA(tarsStakingId, token)
    stakingPool = stakingPoolPda[0]

    const acc2 = await createAccountBankRun(client, provider.wallet.payer, mint, stakingPool)
    rewardPoolAta = (await getAccountBankRun(client, acc2)).address

    await tarsProgram.methods
      .createStakingPool()
      .accountsStrict({
        authority: globalAuthority.publicKey,
        stakingPool: stakingPool,
        mint: token,
        stakingPoolAta: stakingPoolAta,
        rewardPoolAta: rewardPoolAta,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([globalAuthority])
      .rpc()

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      mint,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      mint,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )

    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerPda[0],
      stakingPool,
      0,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: stakerPda[0],
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Mint tokens to reward pool
    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      rewardPoolAta,
      tarsToken,
      BigInt(1000000 * 10 ** TARS_TOKEN_DECIMALS),
    )
  })

  it('Claim only rewards', async () => {
    const currentClock: Clock = await client.getClock()
    const stakeInitialAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const stakerNow = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)

    const initialStakerState = await tarsProgram.account.staker.fetch(stakerNow[0])
    const initialStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(initialStakerState.isInitialized).to.be.true
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const endStakeTime = fetchedStakeDepositReceipt.endTime

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: stakerNow[0],
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeInitialAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.lastClaimTime.toString()).to.equal('0')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())
    expect(finalStakerState.activeDeposits.toString()).to.equal('1')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeInitialAmount.toString())
    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
  })

  it('B Claim after first time claim', async () => {
    const currentClock = await client.getClock()

    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const stakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const stakerInitialState = await tarsProgram.account.staker.fetch(staker)

    // Increase time for two days
    await advanceTimeTo(
      context,
      currentClock,
      currentClock.unixTimestamp + BigInt(SECONDS_IN_A_DAY * 2),
    )

    const rewardsPerDay = stakeDepositReceiptState.amount
      .mul(oneMonthApy)
      .div(new anchor.BN(100))
      .div(new anchor.BN(365))

    try {
      await tarsProgram.methods
        .claim(stakeDepositReceiptState.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      console.log(error)
      throw error
    }

    const stakerFinalState = await tarsProgram.account.staker.fetch(staker)

    const newRewardsClaimed: anchor.BN = stakerFinalState.totalClaimedRewards.sub(
      stakerInitialState.totalClaimedRewards,
    )

    expect(rewardsPerDay.toString()).to.equal('4109589')
    expect(stakerFinalState.totalClaimedRewards > stakerInitialState.totalClaimedRewards).to.be.true
    /**
     * Explanation
     * After first claim, the rewards gets accrued at baase apy
     * Thus: amount * 2 days * 10% / 365 => 10 * 10^9 * 2 * 10 / 365 => 5479452
     * Rewards after first claim: 123287671
     * Rewards after second claim: 123287671 + 5479452 => 128767123
     *
     */
    expect(newRewardsClaimed.toString()).to.equal('5479452')
    expect(stakerFinalState.totalClaimedRewards.toString()).to.equal('128767123')
  })

  it('Claim after first time and time has not passed to earned new rewards', async () => {
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )
    const stakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    try {
      await tarsProgram.methods
        .claim(stakeDepositReceiptState.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('NoRewardsToClaim')
        expect(error.error.errorCode.number).to.be.eq(6010)
      } else {
        throw error
      }
    }
  })
})

describe('Claim and full ', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // User2
  let user2: Keypair = Keypair.generate()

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
          address: user2.publicKey,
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

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )
  })

  it('Claim and end stake', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.not.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('0')
    expect(finalStakerState.activeDeposits.toString()).to.equal('0')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(finalStakeDepositReceiptState.active).to.be.false
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
  })

  it('Should not be able to claim for an ended stake deposit receipt', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(fetchedStakeDepositReceipt.active).to.be.false

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('StakeDepositReceiptNotActive')
        expect(error.error.errorCode.number).to.be.eq(6012)
      } else {
        throw error
      }
    }
  })
})

describe('Claim and partial', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // User2
  let user2: Keypair = Keypair.generate()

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
          address: user2.publicKey,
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

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )
  })

  it('Claim and partial unstake', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.unstakedAmount.toString()).to.equal('0')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.not.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal(
      getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS).toString(),
    )
    expect(finalStakerState.activeDeposits.toString()).to.equal('1')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(finalStakeDepositReceiptState.unstakedAmount.toString()).to.equal(
      getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS).toString(),
    )
    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
  })

  it('Should not be able to claim rewards again if the amunt overxceeeds the total stake deposit', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const currentClock = await client.getClock()

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    // Increase time for two days
    await advanceTimeTo(
      context,
      currentClock,
      currentClock.unixTimestamp + BigInt(SECONDS_IN_A_DAY * 1),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(9, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('InvalidPartialUnstakeAmount')
        expect(error.error.errorCode.number).to.be.eq(6011)
      } else {
        throw error
      }
    }
  })

  it('Should be able to claim again rewards for remaining stake', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const currentClock = await client.getClock()
    const stakeAmount = getFormattedTokenAmount(10, TARS_TOKEN_DECIMALS)

    const initialStakerState = await tarsProgram.account.staker.fetch(staker)
    const initialStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    // Increase time for two days
    await advanceTimeTo(
      context,
      currentClock,
      currentClock.unixTimestamp + BigInt(SECONDS_IN_A_DAY * 1),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('123287671')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('123287671')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('123287671')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.unstakedAmount.toString()).to.equal('5000000000')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.not.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('0')
    expect(finalStakerState.activeDeposits.toString()).to.equal('0')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.unstakedAmount.toString()).to.equal(
      getFormattedTokenAmount(10, TARS_TOKEN_DECIMALS).toString(),
    )
    expect(finalStakeDepositReceiptState.active).to.be.false
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
  })

  it('Should not be able to claim rewards if stake deposit receipt is ended', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('StakeDepositReceiptNotActive')
        expect(error.error.errorCode.number).to.be.eq(6012)
      } else {
        throw error
      }
    }
  })
})

describe('Claim partial', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // User2
  let user2: Keypair = Keypair.generate()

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
          address: user2.publicKey,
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

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )
  })

  it('Claim partial', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimPartial: { 0: getFormattedTokenAmount(0.05, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.accumulatedRewards.toString()).to.equal('0')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('10000000000')
    expect(finalStakerState.activeDeposits.toString()).to.equal('1')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
    expect(BigInt(finalStakeDepositReceiptState.accumulatedRewards.toString()) > BigInt(0)).to.be
      .true
  })

  it('Should be able to claim remaining rewards for a stake deposit receipt that has made partial claim', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      0,
    )

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(fetchedStakeDepositReceipt.active).to.be.true

    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // IF YOU TRY AGAIN THEN IT SHOULD THROW AN ERROR NOW YES.
    const finalFetchedStakeDeposit = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalFetchedStakeDeposit.active).to.be.false
    expect(finalFetchedStakeDeposit.accumulatedRewards.toString()).to.be.equal('0')

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('StakeDepositReceiptNotActive')
        expect(error.error.errorCode.number).to.be.eq(6012)
      } else {
        throw error
      }
    }
  })

  it('Claim partial + Claim partial with full remaining rewards', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      1,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.05, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.not.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.not.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.not.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.not.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('2')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.accumulatedRewards.toString()).to.equal('0')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('10000000000')
    expect(finalStakerState.activeDeposits.toString()).to.equal('1')
    expect(finalStakerState.nonce.toString()).to.equal('2')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    const partialStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(partialStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(partialStakeDepositReceiptState.active).to.be.true
    expect(BigInt(partialStakeDepositReceiptState.accumulatedRewards.toString()) > BigInt(0)).to.be
      .true

    // Perform another claim partial with full remaining amount
    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.073287671, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(finalStakeDepositReceiptState.accumulatedRewards.toString()).to.be.equal('0')
  })

  it('Claim partial + Claim and partial unstake after a period to accumulate more rewards', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      2,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.05, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal('20000000000')

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.not.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.not.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.not.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.not.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal('20000000000')
    expect(initialStakerState.activeDeposits.toString()).to.equal('2')
    expect(initialStakerState.nonce.toString()).to.equal('3')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.accumulatedRewards.toString()).to.equal('0')

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal('20000000000')

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('20000000000')
    expect(finalStakerState.activeDeposits.toString()).to.equal('2')
    expect(finalStakerState.nonce.toString()).to.equal('3')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    const partialStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(partialStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(partialStakeDepositReceiptState.active).to.be.true
    expect(BigInt(partialStakeDepositReceiptState.accumulatedRewards.toString()) > BigInt(0)).to.be
      .true

    const currentClock2 = await client.getClock()

    context.setClock(
      new Clock(
        currentClock2.slot,
        currentClock2.epochStartTimestamp,
        currentClock2.epoch,
        currentClock2.leaderScheduleEpoch,
        currentClock2.unixTimestamp * BigInt(2),
      ),
    )

    // Perform another claim partial with full remaining amount
    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimAndPartialUnStake: { 0: getFormattedTokenAmount(1, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(finalStakeDepositReceiptState.accumulatedRewards.toString()).to.be.equal('0')
  })

  it('Claim partial + claim only', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      3,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.05, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Expects

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('29000000000')
    expect(finalStakerState.activeDeposits.toString()).to.equal('3')
    expect(finalStakerState.nonce.toString()).to.equal('4')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    const partialStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(partialStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(partialStakeDepositReceiptState.active).to.be.true
    expect(BigInt(partialStakeDepositReceiptState.accumulatedRewards.toString()) > BigInt(0)).to.be
      .true

    const currentClock2 = await client.getClock()

    context.setClock(
      new Clock(
        currentClock2.slot,
        currentClock2.epochStartTimestamp,
        currentClock2.epoch,
        currentClock2.leaderScheduleEpoch,
        currentClock2.unixTimestamp * BigInt(2),
      ),
    )

    // Perform another claim partial with full remaining amount
    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimOnly: {},
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(finalStakeDepositReceiptState.accumulatedRewards.toString()).to.be.equal('0')
  })

  it('Claim partial + claim partial again', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      4,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.05, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Expects

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal('39000000000')
    expect(finalStakerState.activeDeposits.toString()).to.equal('4')
    expect(finalStakerState.nonce.toString()).to.equal('5')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    const partialStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(partialStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(partialStakeDepositReceiptState.active).to.be.true
    expect(BigInt(partialStakeDepositReceiptState.accumulatedRewards.toString()) > BigInt(0)).to.be
      .true

    // Perform another claim partial with full remaining amount
    await tarsProgram.methods
      .claim(fetchedStakeDepositReceipt.stakeNonce, {
        claimPartial: { 0: getFormattedTokenAmount(0.03, TARS_TOKEN_DECIMALS) },
      })
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        stakeDepositReceipt: stakeDepositReceipt[0],
        userRewardsAta: userTokenAccount,
        rewardPoolAta: rewardPoolAta,
        stakingPoolAta: stakingPoolAta,
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.active).to.be.true
    // 73287671 - 0.03*10^9 = 43.287.671
    expect(finalStakeDepositReceiptState.accumulatedRewards.toString()).to.be.equal('43287671')
  })
})

describe('Claim edge cases', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // User2
  let user2: Keypair = Keypair.generate()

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
          address: user2.publicKey,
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

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )
  })

  it('Claim after admin change APY should not affect the user stake', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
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

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    // Fetch previous APY
    const previousApyMapping = (await tarsProgram.account.globalConfig.fetch(globalConfig))
      .apyMapping

    expect(previousApyMapping.periods[0].minDays).to.be.equal(30)
    expect(previousApyMapping.periods[0].apyBps).to.be.equal(15)

    // Update APY for the same period
    await tarsProgram.methods
      .updateStakingPoolApy(30, 73, null)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    // Fetch new APY
    const newApyMapping = (await tarsProgram.account.globalConfig.fetch(globalConfig)).apyMapping

    expect(newApyMapping.periods[0].minDays).to.be.equal(30)
    expect(newApyMapping.periods[0].apyBps).to.be.equal(73)

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    // Expects

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.apy).to.equal(15)

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(finalStakerState.activeDeposits.toString()).to.equal('1')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    expect(balanceDifference > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeAmount.toString())
    expect(finalStakeDepositReceiptState.active).to.be.true
    expect(finalStakeDepositReceiptState.apy).to.equal(15)
    expect(
      BigInt(finalStakeDepositReceiptState.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceipt.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptState.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceipt.lastClaimTime.toString()),
    ).to.be.true
  })

  it('Should not be able to claim and partial unstake with more than value unstaked accumulated', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      1,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(5, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    const newClock = await client.getClock()

    context.setClock(
      new Clock(
        newClock.slot,
        newClock.epochStartTimestamp,
        newClock.epoch,
        newClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber() * 2),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, {
          claimAndPartialUnStake: { 0: getFormattedTokenAmount(28, TARS_TOKEN_DECIMALS) },
        })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('InvalidPartialUnstakeAmount')
        expect(error.error.errorCode.number).to.be.eq(6011)
      } else {
        console.error('Unexpected error:', error)
        throw error
      }
    }
  })
})

describe('Claim math apy resolution', () => {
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
      BigInt('1000000000000000000'),
    )
  })

  it('Claim after stake lock period results in rewards for complete period plus base apy rewards', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const initialStakerState = await tarsProgram.account.staker.fetch(staker)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const endStakeTime = fetchedStakeDepositReceipt.endTime

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(endStakeTime.toNumber()) + BigInt(SECONDS_IN_A_DAY * 30),
      ),
    )

    // Fetch previous APY
    const previousApyMapping = (await tarsProgram.account.globalConfig.fetch(globalConfig))
      .apyMapping

    expect(previousApyMapping.periods[0].minDays).to.be.equal(30)
    expect(previousApyMapping.periods[0].apyBps).to.be.equal(15)

    // Update APY for the same period
    await tarsProgram.methods
      .updateStakingPoolApy(30, 10, null)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    // Fetch new APY
    const newApyMapping = (await tarsProgram.account.globalConfig.fetch(globalConfig)).apyMapping

    expect(newApyMapping.periods[0].minDays).to.be.equal(30)
    expect(newApyMapping.periods[0].apyBps).to.be.equal(10)

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    expect(initialStakerState.totalClaimedRewards.toString()).to.be.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.be.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.lastClaimTime.toString()).to.be.equal('0')

    const stakerFinalState = await tarsProgram.account.staker.fetch(staker)

    const finalStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceipt.active).to.be.true

    /**
     * Calculation breakdown:
     * 
     * AMOUNT = 10000000000
     * 
     * Deposit reward days ==> 30
     * Locking period end reward days ==> 30
     * 
     * APY INIT = 15%
     * APY  = 10% 

     * REWARD 1 =  123287671
     *
     * CHECK: ==>  (10000000000 * 15 * 30) / (100 * 365) ==> 123287671
     *
     * REWARDD 2 = 82191780
     *
     * CHECK ==>  (10000000000 * 10 * 30) / (100 * 365) ==> 82191780
     *
     * SUM = REWARD1 + REWARD2 = 123287671 + 82191780 = 205479451
     */
    expect(stakerFinalState.totalClaimedRewards.toString()).to.be.equal('205479451')
  })
})

describe('Claim math apy resolution before stake lock period ends', () => {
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
      BigInt('1000000000000000000'),
    )
  })

  it('Claim before stake lock period ends', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const initialStakerState = await tarsProgram.account.staker.fetch(staker)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const endStakeTime = fetchedStakeDepositReceipt.endTime
    const startClaimTime = fetchedStakeDepositReceipt.startTime.toNumber()

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(startClaimTime) + BigInt(SECONDS_IN_A_DAY * 15),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimOnly: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    expect(initialStakerState.totalClaimedRewards.toString()).to.be.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.be.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.lastClaimTime.toString()).to.be.equal('0')

    const stakerFinalState = await tarsProgram.account.staker.fetch(staker)

    const finalStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceipt.active).to.be.true

    /**
     * Calculation breakdown:
     * 
     * AMOUNT = 10000000000
     * 
     * Deposit reward days ==> 30
     * Locking days passed ==> 15
     * 
     * APY INIT = 15%

     * REWARD 1 =  123287671
     *
     * CHECK: ==>  (10000000000 * 15 * 15) / (100 * 365) ==> 61643835
     
     */
    expect(stakerFinalState.totalClaimedRewards.toString()).to.be.equal('61643835')
  })
})

describe('Claim and end before stake period end means unstake penalty will be applied', () => {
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
      BigInt('1000000000000000000'),
    )
  })

  it('Claim and end before lock period ends', async () => {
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
      .accountsStrict({
        user: user.publicKey,
        staker: staker,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user])
      .rpc()

    const currentClock = await client.getClock()

    const initialStakerState = await tarsProgram.account.staker.fetch(staker)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const startClaimTime = fetchedStakeDepositReceipt.startTime.toNumber()

    const initialUserTokenAccount = await getAccountBankRun(client, userTokenAccount)

    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(startClaimTime) + BigInt(SECONDS_IN_A_DAY * 15),
      ),
    )

    try {
      await tarsProgram.methods
        .claim(fetchedStakeDepositReceipt.stakeNonce, { claimAndEnd: {} })
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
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

    expect(initialStakerState.totalClaimedRewards.toString()).to.be.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.be.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true
    expect(fetchedStakeDepositReceipt.lastClaimTime.toString()).to.be.equal('0')

    const stakerFinalState = await tarsProgram.account.staker.fetch(staker)

    const finalStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceipt.active).to.be.false

    /**
      * Calculation breakdown:
      * 
      * AMOUNT = 10000000000
      * 
      * Deposit reward days ==> 30
      * Locking days passed ==> 15
      * 
      * APY INIT = 15%
 
      * REWARD 1 =  123287671
      *
      * CHECK: ==>  (10000000000 * 15 * 15) / (100 * 365) ==> 61643835
      * 
      * UNSTAKE AMOUNT = 10000000000
      * PENALTY RATE = 10%
      * 
      * PENALTY AMOUNT = 10000000000 - 10000000000 * 10%  = 9.000.000.000
      */
    expect(stakerFinalState.totalClaimedRewards.toString()).to.be.equal('61643835')
    expect(stakerFinalState.totalStaked.toString()).to.be.equal('0')

    const finalUserTokenAccount = await getAccountBankRun(client, userTokenAccount)

    expect(BigInt(finalUserTokenAccount.amount) > BigInt(initialUserTokenAccount.amount)).to.be.true
    const totalAmountRewardedAndUnstaked =
      BigInt(finalUserTokenAccount.amount) - BigInt(initialUserTokenAccount.amount)

    expect(totalAmountRewardedAndUnstaked.toString()).to.be.equal('9061643835')
  })
})
