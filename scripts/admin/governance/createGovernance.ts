import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { getGlobalConfigPDA, getGovernanceConfigPDA } from '../../utils/accounts'
import { printInfo, printSuccess } from '../../utils/printer'

import * as params from '../../params/governance_params.json'

dotenv.config()

const main = async (walletName: string) => {
  printInfo('Creating Governance Config...')

  console.log(params)

  const {
    governanceAuthority,
    transactionsHoldUpTime,
    votingBaseTime,
    votingCoolOffTime,
    minCommunityWeightToCreateProposal,
    requiredSignatoriesCount,
  } = params

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)
  const governanceConfigPda = await getGovernanceConfigPDA(
    program.programId,
    new PublicKey(governanceAuthority),
  )

  const globalConfig = globalConfigPda[0]
  const governanceConfig = governanceConfigPda[0]

  console.log(globalConfig)
  console.log(governanceConfig)

  printInfo('Creating Governance Config...')
  const govAuth = new PublicKey(governanceAuthority)

  const tx = await program.methods
    .createGovernance(
      govAuth,
      new anchor.BN(transactionsHoldUpTime),
      new anchor.BN(votingBaseTime),
      new anchor.BN(votingCoolOffTime),
      new anchor.BN(minCommunityWeightToCreateProposal),
      new anchor.BN(requiredSignatoriesCount),
    )
    .accounts({
      authority: wallet.publicKey,
      globalConfig: globalConfig,
      governanceConfig: governanceConfig,
      systemProgram: SystemProgram.programId,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Governance Config Created!')
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
