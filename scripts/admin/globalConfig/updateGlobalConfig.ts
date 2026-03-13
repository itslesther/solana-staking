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

const main = async (walletName: string) => {
  printInfo('Updating Global Config...')

  const {
    programAddress,
    poolTokenAddress,
    minStakeAmount,
    maxStakeAmount,
    oneMonthApy,
    sixMonthsApy,
    oneYearApy,
    tokenDecimals,
  } = params

  const minStakeAmountBN = new anchor.BN(minStakeAmount).mul(new anchor.BN(10 ** tokenDecimals))
  const maxStakeAmountBN = new anchor.BN(maxStakeAmount).mul(new anchor.BN(10 ** tokenDecimals))

  const oneMonthApyBN = new anchor.BN(oneMonthApy)
  const sixMonthsApyBN = new anchor.BN(sixMonthsApy)
  const oneYearApyBN = new anchor.BN(oneYearApy)

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const poolToken: PublicKey = new PublicKey(poolTokenAddress)

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const programId = new PublicKey(programAddress)

  const program = new anchor.Program(idl, provider)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)

  const globalConfig = globalConfigPda[0]

  printInfo('Updating Global Config...')

  const tx = await program.methods
    .updateGlobalConfig(
      minStakeAmountBN,
      maxStakeAmountBN,
      oneMonthApyBN,
      sixMonthsApyBN,
      oneYearApyBN,
    )
    .accounts({
      authority: wallet.publicKey,
      globalConfig: globalConfig,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Global Config Updated!')
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
