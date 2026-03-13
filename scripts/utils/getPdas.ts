import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey } from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { createTokenAccount, getGlobalConfigPDA, getStakingPoolPDA } from './accounts'
import { printInfo, printSuccess } from './printer'

dotenv.config()

const main = async (walletName: string, poolTokenAddress: string) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider)

  printInfo('Getting PDAs...')
  printInfo(`Program ID: ${program.programId.toString()}`)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)
  const globalConfig = globalConfigPda[0]
  const globalConfigBump = globalConfigPda[1]

  printSuccess(`GLOBAL CONFIG PDA: ${globalConfig.toString()}`)
  printSuccess(`GLOBAL CONFIG BUMP: ${globalConfigBump}`)

  const stakingPoolPda = await getStakingPoolPDA(program.programId, new PublicKey(poolTokenAddress))
  const stakingPool = stakingPoolPda[0]

  printSuccess(`STAKING POOL PDA: ${stakingPool.toString()}`)
  printSuccess(`STAKING POOL BUMP: ${stakingPoolPda[1]}`)

  const rewardsPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: new PublicKey(poolTokenAddress),
    to: stakingPool,
    payer: wallet,
    allowOffCurve: true,
  })

  printSuccess(`REWARD POOL ATA: ${rewardsPoolAta.address.toString()}`)

  const stakingPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: new PublicKey(poolTokenAddress),
    to: globalConfig,
    payer: wallet,
    allowOffCurve: true,
  })

  printSuccess(`STAKING POOL ATA: ${stakingPoolAta.address.toString()}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName, poolTokenAddress] = args

main(walletName, poolTokenAddress).catch((err) => console.error(err))
