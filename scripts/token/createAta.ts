import { clusterApiUrl, Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js'
import { createAssociatedTokenAccount } from '@solana/spl-token'
import bs58 from 'bs58'
import path from 'path'

const main = async (tokenAddress: string, to: string) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, '../../keys/w1.json')
  const feePayer = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const mintPubkey = new PublicKey(tokenAddress)

  // 1) use build-in function
  {
    let ata = await createAssociatedTokenAccount(
      connection, // connection
      feePayer, // fee payer
      mintPubkey, // mint
      new PublicKey(to), // owner,
    )
    console.log(`ATA: ${ata.toBase58()}`)
  }
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, tokenAddress, to] = args
const tokenAcc = tokenAddress
const toAcc = to

main(tokenAcc, toAcc)
