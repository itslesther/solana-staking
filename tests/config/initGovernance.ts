import { BanksClient } from 'solana-bankrun'
import { Program } from '@coral-xyz/anchor'
import { TarsStaking } from '../../target/types/tars_staking'
import { Keypair, SystemProgram } from '@solana/web3.js'
import { BankrunProvider } from 'anchor-bankrun'
import { initTarsStakingBankRun } from './initBankRun'
import { getGovernanceConfigPDA } from './accounts'
import {
  minCommunityWeightToCreateProposal,
  minVoteThreshold,
  requiredSignatoriesCount,
  votingBaseTime,
  minProposalVoters,
  minVetoVotes,
} from '../utils'
import { web3 } from '@coral-xyz/anchor'

export const initGovernance = async (
  client: BanksClient,
  provider: BankrunProvider,
  globalAuthority: web3.Keypair,
  tarsStakingId: typeof PublicKey,
  tarsProgram: Program<TarsStaking>,
  tarsToken: web3.Keypair,
) => {
  const initTarsStaking = await initTarsStakingBankRun(
    client,
    provider,
    globalAuthority,
    tarsStakingId,
    tarsProgram,
    tarsToken,
  )

  const governanceConfigPda = await getGovernanceConfigPDA(tarsStakingId)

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
      globalConfig: initTarsStaking.globalConfigCreated,
      governanceConfig: governanceConfigPda[0],
      systemProgram: SystemProgram.programId,
    })
    .signers([globalAuthority])
    .rpc()

  return {
    ...initTarsStaking,
    governanceConfigPda,
  }
}
