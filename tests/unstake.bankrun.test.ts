import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, Clock, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  createAccountBankRun,
  createMintBankRun,
  getAccountBankRun,
  getFormattedTokenAmount,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  minStakeAmount,
  mintToBankRun,
  oneMonthApy,
  oneYearApy,
  sixMonthsApy,
  baseApy,
  TARS_PROGRAM_ID,
  TARS_TOKEN_DECIMALS,
  TARS_TOKEN_SECRET_KEY,
  penaltyRate,
} from './utils'
import { getGlobalConfigPDA, getStakeDepositReceiptPDA, getStakingPoolPDA } from './config/accounts'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { getStakerPDA } from './config/users'
import { expect } from 'chai'
import { initTarsStakingBankRun } from './config/initBankRun'
const IDL = require('../target/idl/tars_staking.json')

describe('Unstake before end time', () => {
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
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([globalAuthority])
      .rpc()

    const stakingPoolPda = await getStakingPoolPDA(tarsStakingId, token)
    stakingPool = stakingPoolPda[0]

    const acc2 = await createAccountBankRun(client, provider.wallet.payer, mint, stakingPool)
    rewardPoolAta = (await getAccountBankRun(client, acc2)).address

    await tarsProgram.methods
      .createStakingPool()
      .accounts({
        authority: globalAuthority.publicKey,
        stakingPool: stakingPool,
        mint: token,
        stakingPoolAta: stakingPoolAta,
        rewardPoolAta: rewardPoolAta,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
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
      1000000000000000000,
    )

    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerPda[0],
      stakingPool,
      0,
    )

    const stakeAmount = getFormattedTokenAmount(10, TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accounts({
        user: user.publicKey,
        staker: stakerPda[0],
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

    // Mint tokens to reward pool
    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      rewardPoolAta,
      provider.publicKey,
      BigInt(1000000 * 10 ** TARS_TOKEN_DECIMALS),
    )
  })

  it('Unstake before end time should penalize user', async () => {
    const stakerInitializedPDA = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    const stakerInitialized = stakerInitializedPDA[0]

    const stakeInitialAmount = getFormattedTokenAmount(10, TARS_TOKEN_DECIMALS)

    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerInitialized,
      stakingPool,
      0,
    )

    const initialStakerState = await tarsProgram.account.staker.fetch(stakerInitialized)

    const initialStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)
    const fetchedStakeDepositReceipt = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    const userInitialTokenAccount = await getAccountBankRun(client, userTokenAccount)

    const rewardPoolInitialTokenBalance = await getAccountBankRun(client, rewardPoolAta)

    try {
      await tarsProgram.methods
        .unstake(fetchedStakeDepositReceipt.stakeNonce)
        .accounts({
          user: user.publicKey,
          staker: stakerInitialized,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          stakingPoolAta: stakingPoolAta,
          rewardPoolAta: rewardPoolAta,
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

    // Expects
    const userFinalTokenAccount = await getAccountBankRun(client, userTokenAccount)
    const rewardPoolFinalTokenBalance = await getAccountBankRun(client, rewardPoolAta)

    // Initial staking pool state
    expect(initialStakingPoolState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.lastClaimTime.toString()).to.equal('0')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('0')

    expect(
      BigInt(rewardPoolFinalTokenBalance.amount) > BigInt(rewardPoolInitialTokenBalance.amount),
    ).to.be.true

    // Initial staker state
    expect(initialStakerState.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerState.totalStaked.toString()).to.equal(stakeInitialAmount.toString())
    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceipt.amount.toString()).to.equal(stakeInitialAmount.toString())
    expect(fetchedStakeDepositReceipt.active).to.be.true

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal('0')

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString())).to.equal(BigInt(0))
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString())).to.equal(BigInt(0))
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString())).to.equal(
      BigInt(0),
    )

    // Final staker state
    const finalStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(BigInt(finalStakerState.totalClaimedRewards.toString())).to.equal(BigInt(0))
    expect(finalStakerState.totalStaked.toString()).to.equal('0')
    expect(finalStakerState.activeDeposits.toString()).to.equal('0')
    expect(finalStakerState.nonce.toString()).to.equal('1')

    // Final user state
    const initialBalance = BigInt(userInitialTokenAccount.amount)
    const finalBalance = BigInt(userFinalTokenAccount.amount)
    const balanceDifference = finalBalance - initialBalance

    const unstakedAmount =
      BigInt(fetchedStakeDepositReceipt.amount.toString()) -
      (BigInt(fetchedStakeDepositReceipt.amount.toString()) * BigInt(10)) / BigInt(100)

    expect(balanceDifference > BigInt(0)).to.be.true
    expect(balanceDifference).to.equal(unstakedAmount)

    // Final stake deposit state
    const finalStakeDepositReceiptState = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceipt[0],
    )

    expect(finalStakeDepositReceiptState.amount.toString()).to.equal(stakeInitialAmount.toString())
    expect(finalStakeDepositReceiptState.active).to.be.false
    expect(finalStakeDepositReceiptState.unstakedAmount.toString()).to.equal(
      stakeInitialAmount.toString(),
    )
  })
})

describe('Unstake after end time & rewards claimed - unstake', () => {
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
      1000000000000000000,
    )
  })

  it('Claim & Unstake rewards separately', async () => {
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
      .claim(fetchedStakeDepositReceipt.stakeNonce, { claimOnly: {} })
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

    // Now unstake rewards
    try {
      await tarsProgram.methods
        .unstake(fetchedStakeDepositReceipt.stakeNonce)
        .accounts({
          user: user.publicKey,
          staker: staker,
          stakeDepositReceipt: stakeDepositReceipt[0],
          userRewardsAta: userTokenAccount,
          stakingPoolAta: stakingPoolAta,
          rewardPoolAta: rewardPoolAta,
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
})
