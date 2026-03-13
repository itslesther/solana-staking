import * as anchor from '@coral-xyz/anchor'
import { BN, Program } from '@coral-xyz/anchor'
import { ASSOCIATED_TOKEN_PROGRAM_ID, createMint, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from '@solana/web3.js'
import { describe, it } from 'mocha'
import { TarsStaking } from '../target/types/tars_staking'
import { expect } from 'chai'
import { getGlobalConfigPDA } from './config/accounts'
import {
  sixMonthsApy,
  minStakeAmount,
  oneMonthApy,
  oneYearApy,
  baseApy,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  airdropSol,
  TARS_TOKEN_SECRET_KEY,
  penaltyRate,
} from './utils'

describe('Global Config', () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env()
  const connection = new Connection(provider.connection.rpcEndpoint, 'confirmed')
  anchor.setProvider(provider)

  const program = anchor.workspace.TarsStaking as Program<TarsStaking>

  let wallet = provider.wallet as anchor.Wallet
  const globalAuthority: Keypair = Keypair.fromSecretKey(GLOBAL_CONFIG_AUTHORITY_SECRET_KEY)
  const tarsToken: Keypair = Keypair.fromSecretKey(TARS_TOKEN_SECRET_KEY)

  let token: PublicKey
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
  })

  it('Should not create global config if min stake is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(new BN(0), oneMonthApy, sixMonthsApy, oneYearApy, baseApy, penaltyRate)
        .accounts({
          authority: globalAuthority.publicKey,
          globalConfig,
          systemProgram: SystemProgram.programId,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          tokenProgram: TOKEN_PROGRAM_ID,
          rent: SYSVAR_RENT_PUBKEY,
        })
        .signers([globalAuthority])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('InvalidMinStakeAmount')
        expect(error.error.errorCode.number).to.be.eq(6001)
      } else {
        throw error
      }
    }
  })

  it('Should not create global config if min stake is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(new BN(0), oneMonthApy, sixMonthsApy, oneYearApy, baseApy, penaltyRate)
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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidMinStakeAmount')
      expect(error.error.errorCode.number).to.be.eq(6001)
    }
  })

  it('Should not create global config if one month apy is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(minStakeAmount, 0, sixMonthsApy, oneYearApy, baseApy, penaltyRate)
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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidOneMonthApy')
      expect(error.error.errorCode.number).to.be.eq(6002)
    }
  })

  it('Should not create global config if six months apy is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(
          minStakeAmount,
          oneMonthApy,
          new BN(0),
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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidSixMonthsApy')
      expect(error.error.errorCode.number).to.be.eq(6003)
    }
  })

  it('Should not create global config if one year apy is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(minStakeAmount, oneMonthApy, sixMonthsApy, 0, baseApy, penaltyRate)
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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidOneYearApy')
      expect(error.error.errorCode.number).to.be.eq(6004)
    }
  })

  it('Should not create global config if base apy is zero', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)
    globalConfig = globalConfigPda[0]

    try {
      await program.methods
        .createGlobalConfig(minStakeAmount, oneMonthApy, sixMonthsApy, oneYearApy, 0, penaltyRate)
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
    } catch (error) {
      expect(error.error.errorCode.code).to.be.eq('InvalidBaseApy')
      expect(error.error.errorCode.number).to.be.eq(6024)
    }
  })

  it('Should create global config', async () => {
    const globalConfigPda = await getGlobalConfigPDA(program.programId)

    globalConfig = globalConfigPda[0]

    // Suscribirse al evento
    const listener = program.addEventListener('LogCreateGlobalConfigEvent', (event, slot) => {
      // Verifica que los valores emitidos coinciden con los esperados
      try {
        expect(event.stakeToken.toBase58()).to.eq(token.toBase58())
        expect(event.minStakeAmount.toString()).to.eq(minStakeAmount.toString())
        expect(event.oneMonthApy.toString()).to.eq(oneMonthApy.toString())
        expect(event.sixMonthsApy.toString()).to.eq(sixMonthsApy.toString())
        expect(event.oneYearApy.toString()).to.eq(oneYearApy.toString())
      } catch (error) {
        console.error(error)
      } finally {
        program.removeEventListener(listener)
      }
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
      })
      .signers([globalAuthority])
      .rpc()

    const globalConfigAccount = await program.account.globalConfig.fetch(globalConfigPda[0])

    expect(globalConfigAccount.minStakeAmount.toString()).to.eq(minStakeAmount.toString())

    expect(globalConfigAccount.apyMapping.periods[0].minDays.toString()).to.eq('30')
    expect(globalConfigAccount.apyMapping.periods[0].maxDays.toString()).to.eq('179')

    expect(globalConfigAccount.apyMapping.periods[1].minDays.toString()).to.eq('180')
    expect(globalConfigAccount.apyMapping.periods[1].maxDays.toString()).to.eq('364')

    expect(globalConfigAccount.apyMapping.periods[2].minDays.toString()).to.eq('365')
    expect(globalConfigAccount.apyMapping.periods[2].maxDays).to.be.null

    expect(globalConfigAccount.apyMapping.periods[0].apyBps.toString()).to.eq('15')
    expect(globalConfigAccount.apyMapping.periods[1].apyBps.toString()).to.eq('20')
    expect(globalConfigAccount.apyMapping.periods[2].apyBps.toString()).to.eq('30')
  })
})
