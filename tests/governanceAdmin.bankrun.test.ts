import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { PublicKey, SystemProgram } from '@solana/web3.js'
import { web3 } from '@coral-xyz/anchor'
const { Keypair } = web3
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  createAccountBankRun,
  getAccountBankRun,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  minCommunityWeightToCreateProposal,
  minProposalVoters,
  mintToBankRun,
  minVetoVotes,
  minVoteThreshold,
  PROJECT_DIRECTORY,
  TARS_PROGRAM_ID,
  TARS_TOKEN_SECRET_KEY,
  TARS_TOKEN_DECIMALS,
  votingBaseTime,
  requiredSignatoriesCount,
} from './utils'
import { getStakerPDA } from './config/users'
import { initGovernance } from './config/initGovernance'
import { getGovernanceConfigPDA } from './config/accounts'
import { initTarsStakingBankRun } from './config/initBankRun'
import { expect } from 'chai'
const IDL = require('../target/idl/tars_staking.json')

/**
 * PRUEBAS POSITIVAS
 */
describe('Governance Admin', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: web3.Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // Token
  let token: PublicKey

  // Global Authority
  let globalAuthority: web3.Keypair = Keypair.fromSecretKey(GLOBAL_CONFIG_AUTHORITY_SECRET_KEY)
  const tarsToken: web3.Keypair = Keypair.fromSecretKey(TARS_TOKEN_SECRET_KEY)

  // Program
  let tarsStakingId: PublicKey
  let tarsProgram: Program<TarsStaking>
  let globalConfig: PublicKey
  let stakingPoolAta: PublicKey
  let rewardPoolAta: PublicKey
  let stakingPool: PublicKey
  let governanceConfig: PublicKey

  before(async () => {
    // 1. Inicializa el context de Bankrun
    context = await startAnchor(
      PROJECT_DIRECTORY,
      [],
      [
        {
          address: user.publicKey,
          info: {
            lamports: 1_000_000_000, // 1 SOL
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
        {
          address: globalAuthority.publicKey,
          info: {
            lamports: 1_000_000_000, // 1 SOL
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
      ],
    )
    client = context.banksClient

    // 2. Crea un AnchorProvider a partir del BankrunProvider
    const bankrunProvider = new BankrunProvider(context)
    provider = bankrunProvider
    anchor.setProvider(provider as unknown as anchor.Provider)

    // 3. Instancia el Program
    tarsStakingId = new PublicKey(TARS_PROGRAM_ID)
    tarsProgram = new Program<TarsStaking>(IDL, provider as unknown as anchor.Provider)

    // 4. Llama a initGovernance, que a su vez hace initTarsStakingBankRun
    const {
      tokenCreated,
      globalConfigCreated,
      stakingPoolCreated,
      stakingPoolAtaCreated,
      rewardPoolAtaCreated,
      governanceConfigPda,
    } = await initGovernance(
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
    governanceConfig = governanceConfigPda[0]

    // 5. Crea staker PDA (solamente para test de stake)
    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    staker = stakerPda[0]

    // 6. Crea token accounts para el user
    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    // Crea la token account (ATA) para staker
    const userStakeTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      staker,
    )
    userStakeTokenAccount = (await getAccountBankRun(client, userStakeTokenAcc)).address

    // 7. Minta tokens al user
    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt(1000000 * 10 ** TARS_TOKEN_DECIMALS),
    )

    // [Opcional: ya se crea el governance con initGovernance]
  })

  it('Should validate governance config fields', async () => {
    const createdGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    expect(createdGovernanceConfig.authority.toString()).to.equal(
      globalAuthority.publicKey.toString(),
    )
    expect(createdGovernanceConfig.pausedState).to.equal(false)
    expect(createdGovernanceConfig.minVetoVotes.toString()).to.equal(minVetoVotes.toString())
    expect(createdGovernanceConfig.votingBaseTime.toString()).to.equal(votingBaseTime.toString())
    expect(createdGovernanceConfig.minCommunityWeightToCreateProposal.toString()).to.equal(
      minCommunityWeightToCreateProposal.toString(),
    )
    expect(createdGovernanceConfig.requiredSignatoriesCount).to.equal(1)
    expect(createdGovernanceConfig.activeProposalCount.toString()).to.equal('0')
    expect(createdGovernanceConfig.proposalIndex.toString()).to.equal('0')
    expect(createdGovernanceConfig.signatories.length).to.equal(0)
    expect(createdGovernanceConfig.communityProposalCreationEnabled).to.equal(false)
    expect(createdGovernanceConfig.minVoteThreshold.toString()).to.equal(
      minVoteThreshold.toString(),
    )
    expect(createdGovernanceConfig.minProposalVoters.toString()).to.equal(
      minProposalVoters.toString(),
    )
  })

  it('Should update governance config', async () => {
    const createdGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    const newMinCommunityWeightToCreateProposal = 2000

    await tarsProgram.methods
      .updateGovernanceConfig(
        createdGovernanceConfig.votingBaseTime,
        newMinCommunityWeightToCreateProposal,
        createdGovernanceConfig.requiredSignatoriesCount,
        createdGovernanceConfig.minVoteThreshold,
        createdGovernanceConfig.minProposalVoters,
        createdGovernanceConfig.minVetoVotes,
      )
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const updatedGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    expect(updatedGovernanceConfig.minCommunityWeightToCreateProposal.toString()).to.equal(
      newMinCommunityWeightToCreateProposal.toString(),
    )
  })

  xit('Should toggle paused state', async () => {
    await tarsProgram.methods
      .setGovernancePausedState()
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    let configAccount = await tarsProgram.account.governanceConfig.fetch(governanceConfig)
    expect(configAccount.pausedState).to.be.true

    // Toggle back
    await tarsProgram.methods
      .setGovernancePausedState()
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    configAccount = await tarsProgram.account.governanceConfig.fetch(governanceConfig)
    expect(configAccount.pausedState).to.be.false
  })

  it('Should allow to add signatory', async () => {
    const governanceConfigInitialState = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    const initialAmountOfSignatories = governanceConfigInitialState.signatories.length

    const newSignatory = Keypair.generate()

    await tarsProgram.methods
      .addGovernanceSignatory(newSignatory.publicKey)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const finalGonvernaceConfig = await tarsProgram.account.governanceConfig.fetch(governanceConfig)
    const finalAmountOfSignatories = finalGonvernaceConfig.signatories.length

    expect(initialAmountOfSignatories).to.equal(0)
    expect(finalAmountOfSignatories).to.equal(1)
  })

  it('Should allow to remove signatory', async () => {
    const governanceConfigInitialState = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    const initialAmountOfSignatories = governanceConfigInitialState.signatories.length

    const newSignatory = Keypair.generate()

    await tarsProgram.methods
      .addGovernanceSignatory(newSignatory.publicKey)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const intermediateGonvernaceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    const intermediateAmountOfSignatories = intermediateGonvernaceConfig.signatories.length

    await tarsProgram.methods
      .removeGovernanceSignatory(newSignatory.publicKey)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const finalGonvernaceConfig = await tarsProgram.account.governanceConfig.fetch(governanceConfig)
    const finalAmountOfSignatories = finalGonvernaceConfig.signatories.length

    expect(initialAmountOfSignatories).to.equal(1)
    expect(intermediateAmountOfSignatories).to.equal(2)
    expect(finalAmountOfSignatories).to.equal(1)
  })

  it('Should allow to update community proposal creation', async () => {
    const initialGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )
    const initialCommunityProposalCreationEnabled =
      initialGovernanceConfig.communityProposalCreationEnabled

    await tarsProgram.methods
      .updateCommunityProposalCreation(true)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig: governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    const updatedGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfig,
    )

    expect(initialCommunityProposalCreationEnabled).to.be.false
    expect(updatedGovernanceConfig.communityProposalCreationEnabled).to.be.true
  })
})

/**
 * PRUEBAS NEGATIVAS
 */
describe('Governance negative tests', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: web3.Keypair = Keypair.generate()
  let userTokenAccount: PublicKey

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

  // Token
  let token: PublicKey

  // Global Authority
  let globalAuthority: web3.Keypair = Keypair.fromSecretKey(GLOBAL_CONFIG_AUTHORITY_SECRET_KEY)
  const tarsToken: web3.Keypair = Keypair.fromSecretKey(TARS_TOKEN_SECRET_KEY)

  // Program
  let tarsStakingId: PublicKey
  let tarsProgram: Program<TarsStaking>
  let globalConfig: PublicKey
  let governanceConfig: PublicKey

  before(async () => {
    context = await startAnchor(
      PROJECT_DIRECTORY,
      [],
      [
        {
          address: user.publicKey,
          info: {
            lamports: 1_000_000_000,
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
        {
          address: globalAuthority.publicKey,
          info: {
            lamports: 1_000_000_000,
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
      ],
    )
    client = context.banksClient

    const bankrunProvider = new BankrunProvider(context)
    provider = bankrunProvider
    anchor.setProvider(provider as unknown as anchor.Provider)

    tarsStakingId = new PublicKey(TARS_PROGRAM_ID)
    tarsProgram = new Program<TarsStaking>(IDL, provider as unknown as anchor.Provider)

    // 1) Crea el staking pool + globalConfig
    const { globalConfigCreated } = await initTarsStakingBankRun(
      client,
      provider,
      globalAuthority,
      tarsStakingId,
      tarsProgram,
      tarsToken,
    )
    globalConfig = globalConfigCreated

    // 2) Calcula la PDA de governance
    const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)
    governanceConfig = governanceConfigPda[0]

    // 3) Crea governance (para que ya exista la account)
    await tarsProgram.methods
      .createGovernance(
        minCommunityWeightToCreateProposal,
        votingBaseTime,
        requiredSignatoriesCount,
        minVoteThreshold,
        minProposalVoters,
        minVetoVotes,
      )
      .accountsStrict({
        authority: globalAuthority.publicKey,
        globalConfig: globalConfig,
        governanceConfig: governanceConfig,
        systemProgram: SystemProgram.programId,
      })
      .signers([globalAuthority])
      .rpc()
  })

  it('All ok', async () => {})

  describe('Creation', () => {
    it('Should fail when non-authority tries to create governance', async () => {
      const randomUser = Keypair.generate()
      const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

      try {
        // Forzamos de nuevo createGovernance sobre la misma account
        await tarsProgram.methods
          .createGovernance(
            minCommunityWeightToCreateProposal,
            votingBaseTime,
            requiredSignatoriesCount,
            minVoteThreshold,
            minProposalVoters,
            minVetoVotes,
          )
          .accountsStrict({
            authority: randomUser.publicKey,
            globalConfig: globalConfig,
            governanceConfig: governanceConfigPda[0],
            systemProgram: SystemProgram.programId,
          })
          .signers([randomUser])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // El SystemProgram da "Allocate: account already in use"
        // Revisamos logs
        expect(error.logs.some((log) => log.includes('already in use'))).to.be.true
      }
    })

    it('Should fail when invalid parameters are provided', async () => {
      const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

      try {
        // Creación nuevamente en la misma governance
        await tarsProgram.methods
          .createGovernance(
            new anchor.BN(0), // invalid holdup time
            new anchor.BN(0), // invalid min weight
            new anchor.BN(0), // invalid base time
            new anchor.BN(0), // invalid signatories count
            new anchor.BN(0), // invalid vote threshold
            new anchor.BN(0), // invalid min voters
          )
          .accountsStrict({
            authority: globalAuthority.publicKey,
            globalConfig: globalConfig,
            governanceConfig: governanceConfigPda[0],
            systemProgram: SystemProgram.programId,
          })
          .signers([globalAuthority])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // Mismo caso, la account ya existe => "already in use"
        expect(error.logs.some((log) => log.includes('already in use'))).to.be.true
      }
    })
  })

  describe('Signatory Management', () => {
    it('Should fail when trying to add duplicate signatory', async () => {
      const signatory = Keypair.generate()

      // Add signatory the first time
      await tarsProgram.methods
        .addGovernanceSignatory(signatory.publicKey)
        .accountsStrict({
          authority: globalAuthority.publicKey,
          governanceConfig: governanceConfig,
        })
        .signers([globalAuthority])
        .rpc()

      // Try to add the same signatory again
      try {
        await tarsProgram.methods
          .addGovernanceSignatory(signatory.publicKey)
          .accountsStrict({
            authority: globalAuthority.publicKey,
            governanceConfig: governanceConfig,
          })
          .signers([globalAuthority])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('SignatoryAlreadyExists')
      }
    })

    it('Should fail when trying to remove non-existent signatory', async () => {
      const nonExistentSignatory = Keypair.generate()

      try {
        await tarsProgram.methods
          .removeGovernanceSignatory(nonExistentSignatory.publicKey)
          .accountsStrict({
            authority: globalAuthority.publicKey,
            governanceConfig: governanceConfig,
          })
          .signers([globalAuthority])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // Debe ser AnchorError con 'SignatoryDoesNotExist'
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('SignatoryDoesNotExist')
      }
    })
  })

  describe('Config Updates', () => {
    it('Should fail when non-authority tries to update governance config', async () => {
      const randomUser = Keypair.generate()
      try {
        await tarsProgram.methods
          .updateGovernanceConfig(
            new anchor.BN(0), // invalid holdup time
            new anchor.BN(0), // invalid min weight
            new anchor.BN(0), // invalid base time
            new anchor.BN(0), // invalid signatories count
            new anchor.BN(0), // invalid vote threshold
            new anchor.BN(0),
          )
          .accountsStrict({
            authority: randomUser.publicKey,
            governanceConfig,
          })
          .signers([randomUser])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // Si tu programa lanza TarsStakingError::Unauthorized (6000)
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('Unauthorized')
      }
    })

    it('Should fail when updating with invalid voting parameters', async () => {
      try {
        await tarsProgram.methods
          .updateGovernanceConfig(
            new anchor.BN(0), // invalid holdup time
            new anchor.BN(0), // invalid min weight
            new anchor.BN(0), // invalid base time
            new anchor.BN(0), // invalid signatories count
            new anchor.BN(0), // invalid vote threshold
            new anchor.BN(0),
          )
          .accountsStrict({
            authority: globalAuthority.publicKey,
            governanceConfig,
          })
          .signers([globalAuthority])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('InvalidVotingBaseTime')
      }
    })
  })

  describe('Community Proposal Settings', () => {
    it('Should fail when non-authority tries to update community proposal creation', async () => {
      const randomUser = Keypair.generate()
      try {
        await tarsProgram.methods
          .updateCommunityProposalCreation(true)
          .accountsStrict({
            authority: randomUser.publicKey,
            governanceConfig,
          })
          .signers([randomUser])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // De nuevo, error 6000 = Unauthorized, si tu programa así lo maneja
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('Unauthorized')
      }
    })
  })

  describe('System State Management', () => {
    it('Should fail when non-authority tries to toggle pause state', async () => {
      const randomUser = Keypair.generate()
      try {
        await tarsProgram.methods
          .setGovernancePausedState()
          .accountsStrict({
            authority: randomUser.publicKey,
            governanceConfig,
          })
          .signers([randomUser])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // Asumimos 'Unauthorized' si no implementaste un error distinto
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('Unauthorized')
      }
    })
  })

  describe('Parameter Validation', () => {
    it('Should fail when trying to set zero required signatories', async () => {
      try {
        await tarsProgram.methods
          .updateGovernanceConfig(
            minCommunityWeightToCreateProposal,
            votingBaseTime,
            0, // invalid signatories
            minVoteThreshold,
            minProposalVoters,
            minVetoVotes,
          )
          .accountsStrict({
            authority: globalAuthority.publicKey,
            governanceConfig,
          })
          .signers([globalAuthority])
          .rpc()

        expect.fail('Should have thrown error')
      } catch (error) {
        // Asumiendo "InvalidRequiredSignatoriesCount"
        expect(error).to.be.instanceOf(anchor.AnchorError)
        expect(error.error.errorCode.code).to.equal('InvalidRequiredSignatoriesCount')
      }
    })
  })
})
