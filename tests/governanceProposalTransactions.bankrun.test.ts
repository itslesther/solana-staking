import * as anchor from '@coral-xyz/anchor'
import { Program } from '@coral-xyz/anchor'
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { BankrunProvider } from 'anchor-bankrun'
import { BanksClient, Clock, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { TarsStaking } from '../target/types/tars_staking'
import {
  createAccountBankRun,
  getAccountBankRun,
  GLOBAL_CONFIG_AUTHORITY_SECRET_KEY,
  mintToBankRun,
  PROJECT_DIRECTORY,
  TARS_PROGRAM_ID,
  TARS_TOKEN_DECIMALS,
  TARS_TOKEN_SECRET_KEY,
  ProposalState,
} from './utils'
import { getStakerPDA } from './config/users'
import { initGovernance } from './config/initGovernance'
import { expect } from 'chai'
import {
  getStakeDepositReceiptPDA,
  getGovernanceProposalPDA,
  getGovernanceProposalTransactionPDA,
  getSignatoryRecordPDA,
  getGovernanceConfigPDA,
} from './config/accounts'
import { InstructionData } from './config/types'
const IDL = require('../target/idl/tars_staking.json')
describe('Governance Proposal Transactions', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let userTokenAccount: PublicKey
  let wrongUser: Keypair = Keypair.generate()

  // User - Staker
  let staker: PublicKey
  let userStakeTokenAccount: PublicKey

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
  let governanceConfig: PublicKey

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
          address: globalAuthority.publicKey,
          info: {
            lamports: 1_000_000_000, // 1 SOL equivalent
            data: Buffer.alloc(0),
            owner: SystemProgram.programId,
            executable: false,
          },
        },
        {
          address: wrongUser.publicKey,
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

    //Add user as signatory
    await tarsProgram.methods
      .addGovernanceSignatory(user.publicKey)
      .accountsStrict({
        authority: globalAuthority.publicKey,
        governanceConfig,
      })
      .signers([globalAuthority])
      .rpc()

    // Create proposal
    const currentClock: Clock = await client.getClock()

    const proposalStartDate = (
      BigInt(currentClock.epochStartTimestamp) + BigInt(10000000)
    ).toString()
    const proposalEndDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(90000000)).toString()

    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    await tarsProgram.methods
      .createSignatoryProposal(
        'Test proposal',
        'This is a test proposal',
        new anchor.BN(proposalStartDate),
        new anchor.BN(proposalEndDate),
      )
      .accountsStrict({
        user: user.publicKey,
        governanceConfig,
        proposal: proposalPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()
  })

  it('Should allow to add a transaction to a proposal', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    const proposalTransactionPda = await getGovernanceProposalTransactionPDA(
      tarsStakingId,
      proposalPda[0],
      initialProposal.instructionsCount,
    )

    const instruction: InstructionData = {
      programId: tarsStakingId,
      accounts: [
        {
          pubkey: user.publicKey,
          isSigner: true,
          isWritable: true,
        },
      ],
      data: Buffer.alloc(0),
    }

    await tarsProgram.methods
      .addTransactionToProposal(new anchor.BN(0), instruction)
      .accountsStrict({
        user: user.publicKey,
        governanceConfig,
        proposal: proposalPda[0],
        proposalTransaction: proposalTransactionPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])
    const finalProposalTransaction = await tarsProgram.account.proposalTransaction.fetch(
      proposalTransactionPda[0],
    )

    //Initial proposal
    expect(initialProposal.instructionsCount).to.equal(0)
    expect(initialProposal.isExecutable).to.equal(false)

    //Final proposal
    expect(finalProposal.instructionsCount).to.equal(1)
    expect(finalProposal.isExecutable).to.equal(true)

    //Final proposal transaction
    expect(finalProposalTransaction.instructionIndex).to.equal(0)
    expect(finalProposalTransaction.executedAt).to.equal(null)
    expect(finalProposalTransaction.proposal.toString()).to.equal(proposalPda[0].toString())
  })

  it('Should allow to remove a transaction from a proposal', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)
    const proposalTransactionPda = await getGovernanceProposalTransactionPDA(
      tarsStakingId,
      proposalPda[0],
      0,
    )

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    await tarsProgram.methods
      .removeTransactionFromProposal(new anchor.BN(0), 0)
      .accountsStrict({
        user: user.publicKey,
        governanceConfig,
        proposal: proposalPda[0],
        proposalTransaction: proposalTransactionPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    expect(initialProposal.instructionsCount).to.equal(1)
    expect(initialProposal.isExecutable).to.equal(true)

    expect(finalProposal.instructionsCount).to.equal(0)
    expect(finalProposal.isExecutable).to.equal(false)
  })

  it('Should not allow to sign a signatory proposal if start voting time has not reached', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    const proposalStartVotingTime = initialProposal.startVotingAt

    const currentClock: Clock = await client.getClock()

    const signatoryRecordPda = await getSignatoryRecordPDA(
      tarsStakingId,
      user.publicKey,
      proposalPda[0],
    )

    //Advance clock to before start voting time
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(proposalStartVotingTime.toNumber() - 100000),
      ),
    )

    try {
      await tarsProgram.methods
        .signProposal(new anchor.BN(0))
        .accountsStrict({
          user: user.publicKey,
          signatoryRecord: signatoryRecordPda[0],
          governanceConfig,
          proposal: proposalPda[0],
          systemProgram: SystemProgram.programId,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('StartVotingTimeNotReached')
        expect(error.error.errorCode.number).to.be.eq(6027)
      } else {
        throw error
      }
    }
  })

  it('Sign a signatory proposal will transition to voting state if start voting time has reached', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    const proposalStartVotingTime = initialProposal.startVotingAt

    const currentClock: Clock = await client.getClock()

    const signatoryRecordPda = await getSignatoryRecordPDA(
      tarsStakingId,
      user.publicKey,
      proposalPda[0],
    )

    const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId, governanceConfig)
    const fetchedGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfigPda[0],
    )

    //Advance clock to before start voting time
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(proposalStartVotingTime.toNumber() + 110000),
      ),
    )

    await tarsProgram.methods
      .signProposal(new anchor.BN(0))
      .accountsStrict({
        user: user.publicKey,
        signatoryRecord: signatoryRecordPda[0],
        governanceConfig,
        proposal: proposalPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    const initialProposalState = Object.keys(initialProposal.state)[0]
    const finalProposalState = Object.keys(finalProposal.state)[0]

    const finalGovernanceConfig = await tarsProgram.account.governanceConfig.fetch(
      governanceConfigPda[0],
    )

    const fetchedSignatoryRecord = await tarsProgram.account.signatoryRecord.fetch(
      signatoryRecordPda[0],
    )

    expect(initialProposalState).to.equal(ProposalState.draft)
    expect(finalProposalState).to.equal(ProposalState.voting)

    expect(fetchedGovernanceConfig.activeProposalCount.toString()).to.equal('0')
    expect(finalGovernanceConfig.activeProposalCount.toString()).to.equal('1')

    expect(fetchedSignatoryRecord.signedOff).to.equal(true)
    expect(fetchedSignatoryRecord.signatory.toString()).to.equal(user.publicKey.toString())
    expect(fetchedSignatoryRecord.proposal.toString()).to.equal(proposalPda[0].toString())
  })

  xit('Should not allow to sign a community proposal twice', async () => {})
  xit('Should not allow to sign a community proposal if proposal is not in draft state', async () => {})
  xit('Should not allow to sign a community proposal if not a signatory', async () => {})
  xit('Should allow to sign a community proposal', async () => {})
})
