import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey } from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { getGlobalConfigPDA } from '../../utils/accounts'
import { printInfo, printSuccess } from '../../utils/printer'

import * as params from '../../params/init.json'

dotenv.config()

const main = async (walletName: string, period: number, apy: number) => {
  printInfo('Adding Staking Period...')

  const { programAddress, poolTokenAddress } = params

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const poolToken: PublicKey = new PublicKey(poolTokenAddress)

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const programId = new PublicKey(programAddress)

  const program = new anchor.Program(idl, programId, provider)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)

  const globalConfig = globalConfigPda[0]

  printInfo('Adding Staking Period...')

  const tx = await program.methods
    .addStakingPoolApy(period, apy)
    .accounts({
      authority: wallet.publicKey,
      globalConfig: globalConfig,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Staking Period Added!')
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName, period, apy] = args

main(walletName, Number(period), Number(apy)).catch((err) => console.error(err))
