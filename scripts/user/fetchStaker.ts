import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey } from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { printInfo } from '../utils/printer'
import { getStakerPDA, getStakingPoolPDA } from '../utils/accounts'

dotenv.config()

const main = async (
  walletName: string,
  user: string,
  programAddress: string,
  poolToken: string,
) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const programId = new PublicKey(programAddress)
  const userWallet = new PublicKey(user)

  const program = new anchor.Program(idl, programId, provider)

  const stakingPoolPda = await getStakingPoolPDA(program.programId, new PublicKey(poolToken))

  const stakerPda = await getStakerPDA(program.programId, userWallet, stakingPoolPda[0])

  const staker = await program.account.staker.fetch(stakerPda[0])

  printInfo('Staker fetched...')
  printInfo(`Staker PDA: ${stakerPda[0].toBase58()}`)
  printInfo(`Nonce: ${staker.nonce.toString()}`)
  printInfo(`Total Staked: ${staker.totalStaked.toString()}`)
  printInfo(`Total Rewards Claimed: ${staker.totalRewardsClaimed.toString()}`)
  printInfo(`Total Rewards Claimed: ${staker.totalRewardsClaimed.toString()}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName, user, programAddress, poolToken] = args

main(walletName, user, programAddress, poolToken).catch((err) => console.error(err))
