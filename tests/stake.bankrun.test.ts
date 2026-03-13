import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  createAccountBankRun,
  getAccountBankRun,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  minStakeAmount,
  mintToBankRun,
  PROJECT_DIRECTORY,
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

describe('Stake', () => {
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
      PROJECT_DIRECTORY,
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

  it('Should not be able to stake if stake is lower than min stake amount', async () => {
    const stakeAmount = new anchor.BN(minStakeAmount.sub(new anchor.BN(1)))

    try {
      // Stake Deposit Receipt
      const stakeDepositReceipt = await getStakeDepositReceiptPDA(
        tarsStakingId,
        staker,
        stakingPool,
        0,
      )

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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidMinDepositAmount')
      expect(error.error.errorCode.number).to.be.eq(6005)
    }
  })

  it('Stake for thirty days period', async () => {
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

    // End staker state
    const stakerState = await tarsProgram.account.staker.fetch(staker)

    expect(stakerState.totalStaked.toString()).to.equal(stakeAmount.toString())
    expect(stakerState.activeDeposits.toString()).to.equal('1')
    expect(stakerState.nonce.toString()).to.equal('1')
  })

  it('Stake for six months period', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceiptNew = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      1,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    //Inital staker state
    const initialStakerState = await tarsProgram.account.staker.fetch(staker)

    await tarsProgram.methods
      .stake(stakeAmount, 180)
      .accounts({
        user: user.publicKey,
        staker: staker,
        stakeTokenMint: token,
        userAta: userTokenAccount,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceiptNew[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([user])
      .rpc()

    expect(initialStakerState.activeDeposits.toString()).to.equal('1')
    expect(initialStakerState.nonce.toString()).to.equal('1')

    // End staker state
    const endStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(endStakerState.totalStaked.toString()).to.equal('20000000000')
    expect(endStakerState.activeDeposits.toString()).to.equal('2')
    expect(endStakerState.nonce.toString()).to.equal('2')
  })

  it('Stake for one year period', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      2,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    //Inital staker state
    const initialStakerState = await tarsProgram.account.staker.fetch(staker)

    await tarsProgram.methods
      .stake(stakeAmount, 365)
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

    expect(initialStakerState.activeDeposits.toString()).to.equal('2')
    expect(initialStakerState.nonce.toString()).to.equal('2')

    // End staker state
    const endStakerState = await tarsProgram.account.staker.fetch(staker)

    expect(endStakerState.totalStaked.toString()).to.equal('30000000000')
    expect(endStakerState.activeDeposits.toString()).to.equal('3')
    expect(endStakerState.nonce.toString()).to.equal('3')
  })

  it('Should not be able to stake if program has ended', async () => {
    // Stake Deposit Receipt
    const stakeDepositReceipt = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker,
      stakingPool,
      3,
    )

    const stakeAmount = new anchor.BN(10 * 10 ** TARS_TOKEN_DECIMALS)

    await tarsProgram.methods
      .closeProgram()
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    try {
      await tarsProgram.methods
        .stake(stakeAmount, 365)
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
    } catch (e) {
      expect(e.error.errorCode.code).to.be.eq('ProgramEnded')
      expect(e.error.errorCode.number).to.be.eq(6025)
    }
  })
})
