import * as anchor from '@coral-xyz/anchor'
import { BN } from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { AnchorProvider, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import { TarsStaking as Idl } from '../../../target/types/tars_staking'
import path from 'path'

import dotenv from 'dotenv'
import { getGlobalConfigPDA, getGovernanceConfigPDA } from '../../utils/accounts'
import { printInfo, printSuccess } from '../../utils/printer'

import * as params from '../../params/governance_params.json'

dotenv.config()

const main = async (walletName: string) => {
  printInfo('Updating Community Proposal Creation...')

  console.log(params)

  const { governanceAuthority, communityProposalCreationEnabled } = params

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const program = new anchor.Program(TarsStakingIDL as Idl, provider)

  const governanceConfigPda = await getGovernanceConfigPDA(
    program.programId,
    new PublicKey(governanceAuthority),
  )

  const governanceConfig = governanceConfigPda[0]

  console.log(governanceConfig)

  const tx = await program.methods
    .updateCommunityProposalCreation(communityProposalCreationEnabled)
    .accountsStrict({
      authority: wallet.publicKey,
      governanceConfig: governanceConfig,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Community Proposal Creation Updated!')
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
