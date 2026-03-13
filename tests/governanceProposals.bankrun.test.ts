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
} from './utils'
import { getStakerPDA } from './config/users'
import { initGovernance } from './config/initGovernance'
import { expect } from 'chai'
import {
  getGovernanceConfigPDA,
  getGovernanceProposalPDA,
  getStakeDepositReceiptPDA,
} from './config/accounts'
const IDL = require('../target/idl/tars_staking.json')

describe('Governance Proposal creations and edits', () => {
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
  })

  it('Should allow signatory to create a signatory proposal', async () => {
    const currentClock: Clock = await client.getClock()

    const proposalStartDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(1000)).toString()
    const proposalEndDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(2000)).toString()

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

    const proposalFetched = await tarsProgram.account.proposal.fetch(proposalPda[0])

    expect(proposalFetched.name).to.equal('Test proposal')
    expect(proposalFetched.descriptionLink).to.equal('This is a test proposal')
    expect(proposalFetched.signatoriesCount).to.equal(0)
    expect(proposalFetched.signatoriesSignedOffCount).to.equal(0)
    expect(proposalFetched.instructionsCount).to.equal(0)
    expect(proposalFetched.instructionsExecutedCount).to.equal(0)
    expect(proposalFetched.voteType).to.deep.equal({ singleChoice: {} })
    expect(proposalFetched.vetoVotes.toString()).to.equal('0')
    expect(proposalFetched.startVotingAt.toString()).to.equal(proposalStartDate)
    expect(proposalFetched.votingEndsAt.toString()).to.equal(proposalEndDate)
    expect(proposalFetched.signingOffAt).to.equal(null)
    expect(proposalFetched.executingAt).to.equal(null)
    expect(proposalFetched.closedAt).to.equal(null)
    expect(proposalFetched.isCommunityProposal).to.equal(false)
    expect(proposalFetched.totalWeight).to.equal(0)
    expect(proposalFetched.yesWeight.toString()).to.equal('0')
    expect(proposalFetched.noWeight.toString()).to.equal('0')
    expect(proposalFetched.totalVoters.toString()).to.equal('0')
  })

  xit('Should allow a staker with enough stake to create a community proposal', async () => {})

  it('Should not allow non-signatory to create a signatory proposal', async () => {
    const currentClock: Clock = await client.getClock()

    const proposalStartDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(1000)).toString()
    const proposalEndDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(2000)).toString()

    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 1)

    try {
      await tarsProgram.methods
        .createSignatoryProposal(
          'Test proposal',
          'This is a test proposal',
          new anchor.BN(proposalStartDate),
          new anchor.BN(proposalEndDate),
        )
        .accountsStrict({
          user: wrongUser.publicKey,
          governanceConfig,
          proposal: proposalPda[0],
          systemProgram: SystemProgram.programId,
        })
        .signers([wrongUser])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('Unauthorized')
        expect(error.error.errorCode.number).to.be.eq(6000)
      } else {
        throw error
      }
    }
  })

  it('Should not allow staker to create a community proposal if community proposal creation is disabled', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 1)

    try {
      await tarsProgram.methods
        .createCommunityProposal('Test proposal', 'This is a test proposal')
        .accountsStrict({
          user: user.publicKey,
          staker: staker,
          governanceConfig,
          proposal: proposalPda[0],
          systemProgram: SystemProgram.programId,
        })
        .signers([user])
        .rpc()
    } catch (error) {
      // Handle AnchorError specifically
      if (error instanceof anchor.AnchorError) {
        expect(error.error.errorCode.code).to.be.eq('CommunityProposalCreationDisabled')
        expect(error.error.errorCode.number).to.be.eq(6013)
      } else {
        throw error
      }
    }
  })

  it('Should allow a signatory to edit his/her proposal', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)
    const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    await tarsProgram.methods
      .editProposal(new anchor.BN(0), 'New name', 'New description link', null, null)
      .accountsStrict({
        user: user.publicKey,
        governanceConfig: governanceConfigPda[0],
        proposal: proposalPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    expect(initialProposal.name).to.equal('Test proposal')
    expect(initialProposal.descriptionLink).to.equal('This is a test proposal')
    expect(finalProposal.name).to.equal('New name')
    expect(finalProposal.descriptionLink).to.equal('New description link')
  })

  it('Should allow to signatory to edit his/her proposal dates', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)
    const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])
    const currentClock: Clock = await client.getClock()

    await tarsProgram.methods
      .editProposal(
        new anchor.BN(0),
        initialProposal.name,
        initialProposal.descriptionLink,
        new anchor.BN(currentClock.epochStartTimestamp + BigInt(1000).toString()),
        new anchor.BN(currentClock.epochStartTimestamp + BigInt(2000).toString()),
      )
      .accountsStrict({
        user: user.publicKey,
        governanceConfig: governanceConfigPda[0],
        proposal: proposalPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    expect(initialProposal.name).to.equal('New name')
    expect(initialProposal.descriptionLink).to.equal('New description link')
    expect(finalProposal.name).to.equal('New name')
    expect(finalProposal.descriptionLink).to.equal('New description link')
    expect(finalProposal.startVotingAt.toNumber()).to.be.greaterThan(
      initialProposal.startVotingAt.toNumber(),
    )
    expect(finalProposal.votingEndsAt.toNumber()).to.be.greaterThan(
      initialProposal.votingEndsAt.toNumber(),
    )
  })

  it('Should allow to signatory to cancel proposal', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)
    const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

    const initialProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    await tarsProgram.methods
      .cancelProposal(new anchor.BN(0))
      .accountsStrict({
        user: user.publicKey,
        governanceConfig: governanceConfigPda[0],
        proposal: proposalPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    const finalProposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    expect(initialProposal.closedAt).to.equal(null)
    expect(finalProposal.closedAt).to.not.equal(null)
  })

  // @TODO: Negative tests
})
