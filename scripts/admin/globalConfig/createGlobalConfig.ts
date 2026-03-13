import * as anchor from '@coral-xyz/anchor'
import {
  clusterApiUrl,
  Connection,
  Keypair,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} from '@solana/web3.js'
import { AnchorProvider, Idl, Wallet } from '@coral-xyz/anchor'
import * as TarsStakingIDL from '../../../target/idl/tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'
import { getGlobalConfigPDA } from '../../utils/accounts'
import { printInfo, printSuccess } from '../../utils/printer'

import * as params from '../../params/init.json'
import { TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { ASSOCIATED_TOKEN_PROGRAM_ID } from '@solana/spl-token'

dotenv.config()

const main = async (walletName: string) => {
  printInfo('Creating Global Config...')

  const {
    minStakeAmount,
    oneMonthApy,
    sixMonthsApy,
    oneYearApy,
    tokenDecimals,
    penaltyRate,
    baseApy,
  } = params

  const minStakeAmountBN = new anchor.BN(minStakeAmount).mul(new anchor.BN(10 ** tokenDecimals))

  const oneMonthApyBN = new anchor.BN(oneMonthApy)
  const sixMonthsApyBN = new anchor.BN(sixMonthsApy)
  const oneYearApyBN = new anchor.BN(oneYearApy)
  const baseApyBN = new anchor.BN(baseApy)
  const penaltyRateBN = new anchor.BN(penaltyRate)
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  console.log('WALLET', wallet.publicKey.toString())

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsStakingIDL as Idl

  const program = new anchor.Program(idl, provider)

  const globalConfigPda = await getGlobalConfigPDA(program.programId)

  const globalConfig = globalConfigPda[0]

  printInfo('Creating Global Config...')

  const tx = await program.methods
    .createGlobalConfig(
      minStakeAmountBN,
      oneMonthApyBN,
      sixMonthsApyBN,
      oneYearApyBN,
      baseApyBN,
      penaltyRateBN,
    )
    .accounts({
      authority: wallet.publicKey,
      globalConfig: globalConfig,
      systemProgram: SystemProgram.programId,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .signers([wallet])
    .rpc()

  printSuccess('Global Config Created!')
  printInfo(`Tx: ${tx}`)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName] = args

main(walletName).catch((err) => console.error(err))
