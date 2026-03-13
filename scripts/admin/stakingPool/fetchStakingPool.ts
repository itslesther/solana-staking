import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey } from '@solana/web3.js'
import { AnchorProvider, Idl, Program, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { getStakingPoolPDA } from '../../utils/accounts'
import { printInfo } from '../../utils/printer'
import { TarsStaking } from '../../../target/types/tars_staking'

dotenv.config()

const main = async (walletName: string, poolToken: string) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider) as unknown as Program<TarsStaking>

  const stakingPoolPda = await getStakingPoolPDA(program.programId, new PublicKey(poolToken))

  const stakingPoolAccount = await program.account.stakingPool.fetch(stakingPoolPda[0])

  printInfo('Staking Pool Fetched:....')
  printInfo(`Staking Pool PDA: ${stakingPoolPda[0].toBase58()}`)
  printInfo(`Vault: ${stakingPoolAccount.vault}`)
  printInfo(`Total Staked: ${stakingPoolAccount.totalStaked.toString()}`)
  printInfo(
    `Rewards pool last amount claimed: ${stakingPoolAccount.rewardPool['lastAmount'].toString()}`,
  )
  printInfo(
    `Rewards pool last timestamp: ${stakingPoolAccount.rewardPool['lastClaimTime'].toString()}`,
  )
  printInfo(
    `Rewards pool total rewards claimed: ${stakingPoolAccount.rewardPool[
      'totalRewardsClaimed'
    ].toString()}`,
  )
  printInfo(`Staking pool vault: ${stakingPoolAccount.vault.toString()}`)
  printInfo(`Reward pool vault: ${stakingPoolAccount.rewardPool['rewardVault'].toString()}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName, poolToken] = args

main(walletName, poolToken).catch((err) => console.error(err))
