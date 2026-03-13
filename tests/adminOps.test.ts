import * as anchor from '@coral-xyz/anchor'
import { BN, Program } from '@coral-xyz/anchor'
import { ASSOCIATED_TOKEN_PROGRAM_ID, createMint, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { describe } from 'mocha'
import { TarsStaking } from '../target/types/tars_staking'

import { createTokenAccount, getGlobalConfigPDA, getStakingPoolPDA } from './config/accounts'
import { Account } from '@solana/spl-token'
import {
  oneYearApy,
  oneMonthApy,
  sixMonthsApy,
  minStakeAmount,
  baseApy,
  airdropSol,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  TARS_TOKEN_SECRET_KEY,
  penaltyRate,
} from './utils'
import { expect } from 'chai'

describe('Admin operations', () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env()
  const connection = new Connection(provider.connection.rpcEndpoint, 'confirmed')
  anchor.setProvider(provider)

  const program = anchor.workspace.TarsStaking as Program<TarsStaking>

  let wallet = provider.wallet as anchor.Wallet

  const globalAuthority: Keypair = Keypair.fromSecretKey(GLOBAL_CONFIG_AUTHORITY_SECRET_KEY)
  const tarsToken: Keypair = Keypair.fromSecretKey(TARS_TOKEN_SECRET_KEY)

  let token: PublicKey
  let stakingPoolAta: Account
  let rewardPoolAta: Account
  let globalConfig: PublicKey

  before(async () => {
    await airdropSol(provider, globalAuthority.publicKey, 1 * 10 ** 10)

    const mint = await createMint(
      connection,
      wallet.payer,
      wallet.publicKey,
      wallet.publicKey,
      6,
      tarsToken,
    )
    token = mint

    const globalConfigPda = await getGlobalConfigPDA(program.programId)

    globalConfig = globalConfigPda[0]

    stakingPoolAta = await createTokenAccount({
      provider,
      mintPublicKey: token,
      to: globalConfig,
      allowOffCurve: true,
    })

    await program.methods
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
        globalConfig: globalConfigPda[0],
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([globalAuthority])
      .rpc()
  })

  it('Should toggle paused state', async () => {
    await program.methods
      .setGlobalConfigPausedState()
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    let configAccount = await program.account.globalConfig.fetch(globalConfig)
    expect(configAccount.pausedState).to.be.true

    // Toggle back
    await program.methods
      .setGlobalConfigPausedState()
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    configAccount = await program.account.globalConfig.fetch(globalConfig)
    expect(configAccount.pausedState).to.be.false
  })

  it('Should update global config', async () => {
    const config = await program.account.globalConfig.fetch(globalConfig)

    expect(config.minStakeAmount.toString()).to.equal(minStakeAmount.toString())
    expect(config.apyMapping.periods[0].apyBps.toString()).to.equal(oneMonthApy.toString())
    expect(config.apyMapping.periods[1].apyBps.toString()).to.equal(sixMonthsApy.toString())
    expect(config.apyMapping.periods[2].apyBps.toString()).to.equal(oneYearApy.toString())
    expect(config.penaltyRate.toString()).to.equal(penaltyRate.toString())

    const newMinStakeAmount = new anchor.BN(minStakeAmount).add(new anchor.BN(1))

    await program.methods
      .updateGlobalConfig(
        newMinStakeAmount,
        oneMonthApy,
        sixMonthsApy,
        oneYearApy,
        baseApy,
        penaltyRate,
      )
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const updatedConfig = await program.account.globalConfig.fetch(globalConfig)

    expect(updatedConfig.minStakeAmount.toString()).to.equal(newMinStakeAmount.toString())
  })

  it('Should not update global config if invalid penalty rate', async () => {
    const invalidPenaltyRate = new anchor.BN(101)

    try {
      await program.methods
        .updateGlobalConfig(
          minStakeAmount,
          oneMonthApy,
          sixMonthsApy,
          oneYearApy,
          baseApy,
          invalidPenaltyRate,
        )
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidPenaltyRate')
      expect(error.error.errorCode.number).to.be.eq(6016)
    }
  })

  it('Should create staking pool', async () => {
    const stakingPoolPda = await getStakingPoolPDA(program.programId, token)

    rewardPoolAta = await createTokenAccount({
      provider,
      mintPublicKey: token,
      to: stakingPoolPda[0],
      allowOffCurve: true,
    })

    await program.methods
      .createStakingPool()
      .accounts({
        authority: globalAuthority.publicKey,
        stakingPool: stakingPoolPda[0],
        mint: token,
        stakingPoolAta: stakingPoolAta.address,
        rewardPoolAta: rewardPoolAta.address,
        globalConfig,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([globalAuthority])
      .rpc()

    const stakingPool = await program.account.stakingPool.fetch(stakingPoolPda[0])
    expect(stakingPool.authority.toString()).to.equal(globalAuthority.publicKey.toString())
    expect(stakingPool.poolToken.toString()).to.equal(token.toString())
    expect(stakingPool.vault.toString()).to.equal(stakingPoolAta.address.toString())
    expect(stakingPool.totalStaked.toString()).to.equal('0')
  })

  it('Should not update staking pool with invalid penalty rate', async () => {
    const invalidPenaltyRate = new anchor.BN(101)

    try {
      await program.methods
        .updateStakingPoolPenaltyRate(invalidPenaltyRate)
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidPenaltyRate')
      expect(error.error.errorCode.number).to.be.eq(6016)
    }
  })

  it('Should remove APY period', async () => {
    const periodToRemove = 30

    // First verify the period exists
    const initialConfig = await program.account.globalConfig.fetch(globalConfig)
    const initialPeriodIndex = initialConfig.apyMapping.periods.findIndex(
      (p) => p.minDays === periodToRemove,
    )
    expect(initialPeriodIndex).to.not.equal(-1)

    await program.methods
      .removeStakingPoolApy(periodToRemove)
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const updatedConfig = await program.account.globalConfig.fetch(globalConfig)

    // Verify the period was removed
    const newPeriodIndex = updatedConfig.apyMapping.periods.findIndex(
      (p) => p.minDays === periodToRemove,
    )
    expect(newPeriodIndex).to.equal(-1)
  })

  it('Should add new APY period', async () => {
    const minDays = 30
    const maxDays = 60
    const newApy = 25

    await program.methods
      .addStakingPoolApy(minDays, maxDays, newApy)
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const configAccount = await program.account.globalConfig.fetch(globalConfig)

    // Check if the new period and APY were added correctly
    const periodIndex = configAccount.apyMapping.periods.findIndex(
      (p) => p.minDays === minDays && p.maxDays === maxDays,
    )
    expect(periodIndex).to.not.equal(-1)
    expect(configAccount.apyMapping.periods[periodIndex].apyBps.toString()).to.equal(
      newApy.toString(),
    )
  })

  it('Should update existing APY', async () => {
    const minDays = 30 // Using existing period from initial config
    const maxDays = 60
    const newApy = 18

    await program.methods
      .updateStakingPoolApy(minDays, newApy, maxDays)
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const configAccount = await program.account.globalConfig.fetch(globalConfig)

    // Find the period and check if APY was updated
    const periodIndex = configAccount.apyMapping.periods.findIndex(
      (p) => p.minDays === minDays && p.maxDays === maxDays,
    )
    expect(periodIndex).to.not.equal(-1)
    expect(configAccount.apyMapping.periods[periodIndex].apyBps.toString()).to.equal(
      newApy.toString(),
    )
  })

  it('Should not add duplicate period', async () => {
    const existingPeriod = 30 // Period that already exists
    const newApy = 25

    try {
      await program.methods
        .addStakingPoolApy(existingPeriod, null, newApy)
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('PeriodAlreadyExists')
    }
  })

  it('Should not update non-existent period', async () => {
    const nonExistentPeriod = 70 // Period that doesn't exist
    const newApy = 20

    try {
      await program.methods
        .updateStakingPoolApy(nonExistentPeriod, newApy, null)
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidPeriod')
    }
  })

  it('Should not udpate penalty rate if invalid rate', async () => {
    const stakingPoolPda = await getStakingPoolPDA(program.programId, token)
    const invalidPenaltyRate = new anchor.BN(100)

    try {
      await program.methods
        .updateStakingPoolPenaltyRate(invalidPenaltyRate)
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
          stakingPool: stakingPoolPda[0],
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidPenaltyRate')
      expect(error.error.errorCode.number).to.be.eq(6016)
    }
  })

  it('Should update penalty rate edge case', async () => {
    const stakingPoolPda = await getStakingPoolPDA(program.programId, token)
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    const edgePenaltyRate = new anchor.BN(99)

    await program.methods
      .updateStakingPoolPenaltyRate(edgePenaltyRate)
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfigPda[0],
        stakingPool: stakingPoolPda[0],
      })
      .signers([globalAuthority])
      .rpc()

    const globalConfig = await program.account.globalConfig.fetch(globalConfigPda[0])
    expect(globalConfig.penaltyRate.toString()).to.equal(edgePenaltyRate.toString())
  })

  it('Should allow to close program', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)

    const globalConfigStatus = await program.account.globalConfig.fetch(globalConfigPda[0])

    expect(globalConfigStatus.isProgramEnded).to.be.false
    expect(globalConfigStatus.programEndTimestamp.toString()).to.equal('0')

    await program.methods
      .closeProgram()
      .accounts({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfigPda[0],
      })
      .signers([globalAuthority])
      .rpc()

    const globalConfig = await program.account.globalConfig.fetch(globalConfigPda[0])

    expect(globalConfig.isProgramEnded).to.be.true
    expect(globalConfig.programEndTimestamp).to.not.equal(0)
  })

  it('Should set global config authority and accept new authority', async () => {
    const initialGlobalConfig = await program.account.globalConfig.fetch(globalConfig)
    const newAuthority = anchor.web3.Keypair.generate()

    // SET GLOBAL CONFIG NEW AUTHORITY
    await program.methods
      .setGlobalConfigAuthority(newAuthority.publicKey)
      .accounts({ authority: globalAuthority.publicKey, globalConfig })
      .signers([globalAuthority])
      .rpc()

    const newGlobalConfig = await program.account.globalConfig.fetch(globalConfig)

    expect(initialGlobalConfig.authority.toString()).to.equal(globalAuthority.publicKey.toString())
    expect(initialGlobalConfig.pendingAuthority).to.equal(null)

    expect(newGlobalConfig.authority.toString()).to.equal(globalAuthority.publicKey.toString())
    expect(newGlobalConfig.pendingAuthority.toString()).to.equal(newAuthority.publicKey.toString())

    await program.methods
      .acceptGlobalConfigAuthority()
      .accounts({ newAuthority: newAuthority.publicKey, globalConfig })
      .signers([newAuthority])
      .rpc()

    const acceptedGlobalConfig = await program.account.globalConfig.fetch(globalConfig)

    expect(acceptedGlobalConfig.authority.toString()).to.equal(newAuthority.publicKey.toString())
    expect(acceptedGlobalConfig.pendingAuthority).to.equal(null)
  })
})
