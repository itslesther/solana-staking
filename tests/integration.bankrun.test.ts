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

describe('Claim and full unstake', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let user2: Keypair = Keypair.generate()
  let user3: Keypair = Keypair.generate()

  let userTokenAccount: PublicKey
  let user2TokenAccount: PublicKey
  let user3TokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let staker2: PublicKey
  let staker3: PublicKey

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
          address: user3.publicKey,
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
    const staker2Pda = await getStakerPDA(tarsStakingId, user2.publicKey, stakingPool)
    const staker3Pda = await getStakerPDA(tarsStakingId, user3.publicKey, stakingPool)
    staker = stakerPda[0]
    staker2 = staker2Pda[0]
    staker3 = staker3Pda[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    const user2TokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user2.publicKey,
    )
    const user3TokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user3.publicKey,
    )

    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address
    user2TokenAccount = (await getAccountBankRun(client, user2TokenAcc)).address
    user3TokenAccount = (await getAccountBankRun(client, user3TokenAcc)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      provider.publicKey,
      1000 * 10 ** TARS_TOKEN_DECIMALS,
    )

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      user2TokenAccount,
      provider.publicKey,
      1000 * 10 ** TARS_TOKEN_DECIMALS,
    )

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      user3TokenAccount,
      provider.publicKey,
      1000 * 10 ** TARS_TOKEN_DECIMALS,
    )
  })

  it('Claim and end stake for user 1', async () => {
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

  it('Claim user2 and user3 and partial unstake user2', async () => {
    // Stake Deposit Receipt user2
    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    const stakeDepositReceiptUser2 = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker2,
      stakingPool,
      0,
    )

    const stakeDepositReceiptUser3 = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker3,
      stakingPool,
      0,
    )

    const initialStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accounts({
        user: user2.publicKey,
        staker: staker2,
        stakeTokenMint: token,
        userAta: user2TokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceiptUser2[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user2])
      .rpc()

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accounts({
        user: user3.publicKey,
        staker: staker3,
        stakeTokenMint: token,
        userAta: user3TokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceiptUser3[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user3])
      .rpc()

    const intermediateStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    const currentClock = await client.getClock()

    const initialStakerStateUser2 = await tarsProgram.account.staker.fetch(staker2)
    const fetchedStakeDepositReceiptUser2 = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceiptUser2[0],
    )

    const userInitialTokenAccountUser2 = await getAccountBankRun(client, user2TokenAccount)

    const endStakeTime = fetchedStakeDepositReceiptUser2.endTime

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
        .claim(fetchedStakeDepositReceiptUser2.stakeNonce, { claimAndEnd: {} })
        .accounts({
          user: user2.publicKey,
          staker: staker2,
          stakeDepositReceipt: stakeDepositReceiptUser2[0],
          userRewardsAta: user2TokenAccount,
          rewardPoolAta: rewardPoolAta,
          stakingPoolAta: stakingPoolAta,
          stakingPool: stakingPool,
          globalConfig: globalConfig,
          systemProgram: SystemProgram.programId,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([user2])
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
    expect(initialStakingPoolState.totalStaked.toString()).to.equal('0')

    // Initial reward pool state
    expect(initialStakingPoolState.rewardPool.lastAmount.toString()).to.equal('123287671')
    expect(initialStakingPoolState.rewardPool.totalRewardsClaimed.toString()).to.equal('123287671')

    // Initial staker state
    expect(initialStakerStateUser2.totalClaimedRewards.toString()).to.equal('0')
    expect(initialStakerStateUser2.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(initialStakerStateUser2.activeDeposits.toString()).to.equal('1')
    expect(initialStakerStateUser2.nonce.toString()).to.equal('1')

    // Initial stake deposit state
    expect(fetchedStakeDepositReceiptUser2.amount.toString()).to.equal(stakeAmount.toString())
    expect(fetchedStakeDepositReceiptUser2.endTime.toString()).to.equal(endStakeTime.toString())
    expect(fetchedStakeDepositReceiptUser2.active).to.be.true

    // Intermediate staking pool state
    const intermediateStakingPoolAmount = getFormattedTokenAmount(20, TARS_TOKEN_DECIMALS)
    expect(intermediateStakingPoolState.totalStaked.toString()).to.equal(
      intermediateStakingPoolAmount.toString(),
    )

    // Final staking pool state
    const finalStakingPoolState = await tarsProgram.account.stakingPool.fetch(stakingPool)

    expect(finalStakingPoolState.totalStaked.toString()).to.equal(stakeAmount.toString())

    // Final reward pool state'
    expect(BigInt(finalStakingPoolState.rewardPool.lastAmount.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.lastClaimTime.toString()) > BigInt(0)).to.be.true
    expect(BigInt(finalStakingPoolState.rewardPool.totalRewardsClaimed.toString()) > BigInt(0)).to
      .be.true

    // Final staker state
    const finalStakerStateUser2 = await tarsProgram.account.staker.fetch(staker2)

    expect(BigInt(finalStakerStateUser2.totalClaimedRewards.toString()) > BigInt(0)).to.be.true
    expect(finalStakerStateUser2.totalStaked.toString()).to.equal('0')
    expect(finalStakerStateUser2.activeDeposits.toString()).to.equal('0')
    expect(finalStakerStateUser2.nonce.toString()).to.equal('1')

    // Final user state
    const userFinalTokenAccountUser2 = await getAccountBankRun(client, user2TokenAccount)
    const initialBalanceUser2 = BigInt(userInitialTokenAccountUser2.amount)
    const finalBalanceUser2 = BigInt(userFinalTokenAccountUser2.amount)
    const balanceDifferenceUser2 = finalBalanceUser2 - initialBalanceUser2

    expect(balanceDifferenceUser2 > BigInt(0)).to.be.true

    // Final stake deposit state
    const finalStakeDepositReceiptStateUser2 = await tarsProgram.account.stakeDepositReceipt.fetch(
      stakeDepositReceiptUser2[0],
    )

    expect(finalStakeDepositReceiptStateUser2.amount.toString()).to.equal(stakeAmount.toString())
    expect(finalStakeDepositReceiptStateUser2.active).to.be.false
    expect(
      BigInt(finalStakeDepositReceiptStateUser2.startTime.toString()) ===
        BigInt(fetchedStakeDepositReceiptUser2.startTime.toString()),
    ).to.be.true
    expect(
      BigInt(finalStakeDepositReceiptStateUser2.lastClaimTime.toString()) !==
        BigInt(fetchedStakeDepositReceiptUser2.lastClaimTime.toString()),
    ).to.be.true
  })
})
