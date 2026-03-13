import { clusterApiUrl, Connection, PublicKey } from '@solana/web3.js'
import { getMint } from '@solana/spl-token'

const main = async (mintAddress: string) => {
  if (!mintAddress) {
    throw new Error('Mint address is required')
  }

  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const mintAccountPublicKey = new PublicKey(mintAddress)

  let mintAccount = await getMint(connection, mintAccountPublicKey)

  console.log(mintAccount)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, mintAddress] = args
const mintAcc = mintAddress

main(mintAcc)
