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
import {
  getStakeDepositReceiptPDA,
  getGovernanceProposalPDA,
  getVoteRecordPDA,
  getSignatoryRecordPDA,
} from './config/accounts'
import { expect } from 'chai'
const IDL = require('../target/idl/tars_staking.json')

describe('Governance Proposal Voting', () => {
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
    let currentClock: Clock = await client.getClock()

    const proposalStartDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(1000)).toString()
    const proposalEndDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(200000)).toString()

    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    // Create proposal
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

    currentClock = await client.getClock()
    const proposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    //Advance clock to before start voting time
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(proposal.startVotingAt.toNumber() + 100000),
      ),
    )

    const signatoryRecordPda = await getSignatoryRecordPDA(
      tarsStakingId,
      user.publicKey,
      proposalPda[0],
    )

    // Sign proposal to transition to voting state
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
  })

  xit('Should not allow to vote proposal if invalid amount of stake deposit receipts', async () => {})

  it('Should allow to vote proposal', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)

    const stakeDepositReceiptPda = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerPda[0],
      stakingPool,
      0,
    )
    const voteRecordPda = await getVoteRecordPDA(tarsStakingId, user.publicKey, proposalPda[0])

    await tarsProgram.methods
      .voteProposal(new anchor.BN(0), { yes: {} })
      .accountsStrict({
        user: user.publicKey,
        staker: stakerPda[0],
        governanceConfig,
        proposal: proposalPda[0],
        voteRecord: voteRecordPda[0],
        systemProgram: SystemProgram.programId,
      })
      .remainingAccounts([
        {
          pubkey: stakeDepositReceiptPda[0],
          isSigner: false,
          isWritable: true,
        },
      ])
      .signers([user])
      .rpc()

    const proposal = await tarsProgram.account.proposal.fetch(proposalPda[0])
    expect(proposal.yesWeight).to.be.greaterThan(0)
  })

  it('Should allow to relinquish vote', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)
    const proposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    const voteRecordPda = await getVoteRecordPDA(tarsStakingId, user.publicKey, proposalPda[0])

    await tarsProgram.methods
      .relinquishVote(new anchor.BN(0))
      .accountsStrict({
        user: user.publicKey,
        staker: stakerPda[0],
        governanceConfig,
        proposal: proposalPda[0],
        voteRecord: voteRecordPda[0],
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc()

    // @TODO: Add assertions
  })

  xit('Should not allow to vote proposal if staker has no active stake deposit receipts', async () => {})
})

describe('Governance Proposal resolution', () => {
  // Bankrun
  let context: ProgramTestContext
  let provider: BankrunProvider
  let client: BanksClient

  // User
  let user: Keypair = Keypair.generate()
  let user2: Keypair = Keypair.generate()

  let userTokenAccount: PublicKey
  let userTokenAccount2: PublicKey
  let wrongUser: Keypair = Keypair.generate()

  // User - Staker
  let staker: PublicKey
  let staker2: PublicKey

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
        {
          address: user2.publicKey,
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

    const stakerPda2 = await getStakerPDA(tarsStakingId, user2.publicKey, stakingPool)
    staker2 = stakerPda2[0]

    const userTokenAcc = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user.publicKey,
    )
    userTokenAccount = (await getAccountBankRun(client, userTokenAcc)).address

    const userTokenAcc2 = await createAccountBankRun(
      client,
      provider.wallet.payer,
      token,
      user2.publicKey,
    )
    userTokenAccount2 = (await getAccountBankRun(client, userTokenAcc2)).address

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount,
      tarsToken,
      BigInt('1000000000000000000'),
    )

    await mintToBankRun(
      client,
      provider.wallet.payer,
      token,
      userTokenAccount2,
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

    const stakeDepositReceipt2 = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerPda2[0],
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

    await tarsProgram.methods
      .stake(stakeAmount, 30)
      .accountsStrict({
        user: user2.publicKey,
        staker: staker2,
        userAta: userTokenAccount2,
        stakingPoolVault: stakingPoolAta,
        stakeDepositReceipt: stakeDepositReceipt2[0],
        stakingPool: stakingPool,
        globalConfig: globalConfig,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([user2])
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
    let currentClock: Clock = await client.getClock()

    const proposalStartDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(1000)).toString()
    const proposalEndDate = (BigInt(currentClock.epochStartTimestamp) + BigInt(200000)).toString()

    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    // Create proposal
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

    currentClock = await client.getClock()
    const proposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    //Advance clock to before start voting time
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        BigInt(proposal.startVotingAt.toNumber() + 100000),
      ),
    )

    const signatoryRecordPda = await getSignatoryRecordPDA(
      tarsStakingId,
      user.publicKey,
      proposalPda[0],
    )

    // Sign proposal to transition to voting state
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
  })

  it('Should allow to resolve proposal to succeed state', async () => {
    const proposalPda = await getGovernanceProposalPDA(tarsStakingId, 0)

    const stakerPda = await getStakerPDA(tarsStakingId, user.publicKey, stakingPool)
    const staker2Pda = await getStakerPDA(tarsStakingId, user2.publicKey, stakingPool)

    const stakeDepositReceiptPda = await getStakeDepositReceiptPDA(
      tarsStakingId,
      stakerPda[0],
      stakingPool,
      0,
    )
    const voteRecordPda = await getVoteRecordPDA(tarsStakingId, user.publicKey, proposalPda[0])

    await tarsProgram.methods
      .voteProposal(new anchor.BN(0), { yes: {} })
      .accountsStrict({
        user: user.publicKey,
        staker: stakerPda[0],
        governanceConfig,
        proposal: proposalPda[0],
        voteRecord: voteRecordPda[0],
        systemProgram: SystemProgram.programId,
      })
      .remainingAccounts([
        {
          pubkey: stakeDepositReceiptPda[0],
          isSigner: false,
          isWritable: true,
        },
      ])
      .signers([user])
      .rpc()
    // Vote user 2
    const voteRecordPda2 = await getVoteRecordPDA(tarsStakingId, user2.publicKey, proposalPda[0])
    const stakeDepositReceiptPda2 = await getStakeDepositReceiptPDA(
      tarsStakingId,
      staker2Pda[0],
      stakingPool,
      0,
    )

    await tarsProgram.methods
      .voteProposal(new anchor.BN(0), { yes: {} })
      .accountsStrict({
        user: user2.publicKey,
        staker: staker2Pda[0],
        governanceConfig,
        proposal: proposalPda[0],
        voteRecord: voteRecordPda2[0],
        systemProgram: SystemProgram.programId,
      })
      .remainingAccounts([
        {
          pubkey: stakeDepositReceiptPda2[0],
          isSigner: false,
          isWritable: true,
        },
      ])
      .signers([user2])
      .rpc()

    // Advance clock to after voting time
    let clock = await client.getClock()

    const proposal = await tarsProgram.account.proposal.fetch(proposalPda[0])

    context.setClock(
      new Clock(
        clock.slot,
        clock.epochStartTimestamp,
        clock.epoch,
        clock.leaderScheduleEpoch,
        BigInt(proposal.votingEndsAt.toNumber() + 100000),
      ),
    )

    // Resolve proposal
    await tarsProgram.methods
      .resolveProposal(new anchor.BN(0))
      .accountsStrict({
        user: user.publicKey,
        governanceConfig,
        proposal: proposalPda[0],
      })
      .signers([user])
      .rpc()
  })

  xit('Should allow to resolve proposal to failed state', async () => {})
  xit('Should allow to veto proposal if is signatory and proposal voting has not finalized', async () => {})
  xit('Should allow to execute a finalized vote proposal', async () => {})
})
