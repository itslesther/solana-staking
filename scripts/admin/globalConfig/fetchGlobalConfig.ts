import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair } from '@solana/web3.js'
import { AnchorProvider, Idl, Program, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { getGlobalConfigPDA } from '../../utils/accounts'
import { printInfo } from '../../utils/printer'
import { TarsStaking } from '../../../target/types/tars_staking'
dotenv.config()

const main = async (walletName: string) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider) as unknown as Program<TarsStaking>

  const globalConfigPda = await getGlobalConfigPDA(program.programId)

  console.log(globalConfigPda)

  const globalConfigAccount = await program.account.globalConfig.fetch(globalConfigPda[0])

  printInfo('Global Config Fetched:....')
  console.log(globalConfigAccount)
  printInfo(`Min Stake Amount: ${globalConfigAccount.minStakeAmount.toString()}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
