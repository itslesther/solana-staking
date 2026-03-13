import * as anchor from '@coral-xyz/anchor'
import {
  clusterApiUrl,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { createTokenAccount, getGlobalConfigPDA, getStakingPoolPDA } from '../../utils/accounts'
import { printInfo, printSuccess } from '../../utils/printer'

import * as params from '../../params/init.json'
import { TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { ASSOCIATED_TOKEN_PROGRAM_ID } from '@solana/spl-token'

dotenv.config()

const main = async (walletName: string) => {
  printInfo('Creating Staking pool...')

  const { poolTokenAddress } = params

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const poolToken = new PublicKey(poolTokenAddress)

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)
  const stakingPoolPda = await getStakingPoolPDA(program.programId, poolToken)

  const globalConfig = globalConfigPda[0]

  const stakingPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: poolToken,
    to: globalConfig,
    payer: wallet,
    allowOffCurve: true,
  })

  const rewardPoolAta = await createTokenAccount({
    provider,
    mintPublicKey: poolToken,
    to: stakingPoolPda[0],
    payer: wallet,
    allowOffCurve: true,
  })

  const tx = await program.methods
    .createStakingPool()
    .accounts({
      authority: wallet.publicKey,
      stakingPool: stakingPoolPda[0],
      mint: poolToken,
      stakingPoolAta: stakingPoolAta.address,
      rewardPoolAta: rewardPoolAta.address,
      globalConfig: globalConfig,
      systemProgram: SystemProgram.programId,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Staking Pool Created!')
  printInfo(`Staking Pool PDA: ${stakingPoolPda[0].toBase58()}`)
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
