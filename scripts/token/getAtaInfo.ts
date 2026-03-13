import { clusterApiUrl, Connection, PublicKey } from '@solana/web3.js'
import { getAccount } from '@solana/spl-token'

const main = async (ataAccount: string) => {
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const tokenAccountPubkey = new PublicKey(ataAccount)

  let tokenAccount = await getAccount(connection, tokenAccountPubkey)

  console.log(tokenAccount)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, ataAccount] = args
const ataAcc = ataAccount

main(ataAcc)
