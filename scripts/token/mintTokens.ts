import path from 'path'
import { clusterApiUrl, Connection, PublicKey, Keypair } from '@solana/web3.js'
import { mintToChecked } from '@solana/spl-token'

const main = async (tokenAddress: string, amount: number, to: string) => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, '../../keys/w1.json') // Construct the path
  const feePayer = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const mintPubkey = new PublicKey(tokenAddress)

  const tokenAccountPubkey = new PublicKey(to)

  // 1) use build-in function
  {
    let txhash = await mintToChecked(
      connection, // connection
      feePayer, // fee payer
      mintPubkey, // mint
      tokenAccountPubkey, // receiver (should be a token account)
      feePayer, // mint authority
      amount * 10 ** 9, // amount. if your decimals is 9, you mint 10^9 for 1 token.
      9, // decimals
    )
    console.log(`txhash: ${txhash}`)
  }
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, tokenAddress, amount, to] = args

main(tokenAddress, Number(amount), to)
