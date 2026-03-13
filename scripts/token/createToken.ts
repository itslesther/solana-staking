import path from 'path'
import { clusterApiUrl, Connection, Keypair } from '@solana/web3.js'
import { createMint } from '@solana/spl-token'

const main = async () => {
  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  // 5YNmS1R9nNSCDzb5a7mMJ1dwK9uHeAAF4CmPEwKgVWr8
  // const wallet = Keypair.fromSecretKey(
  //   bs58.decode(
  //     '588FU4PktJWfGfxtzpAAXywSNt74AvtroVzGfKkVN1LwRuvHwKGr851uH8czM5qm4iqLbs1kKoMKtMJG4ATR7Ld2',
  //   ),
  // )
  // Load your wallet from a local file. Ensure the path is secure.
  //const wallet = Keypair.fromSecretKey(Uint8Array.from(require('../../keys/wallet.json')))

  // Load your wallet from a local file. Ensure the path is secure.
  const walletPath = path.join(__dirname, '../../keys/w1.json') // Construct the path
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  let mintPubkey = await createMint(
    connection, // connection
    wallet, // fee payer
    wallet.publicKey, // mint authority
    wallet.publicKey, // freeze authority (you can use `null` to disable it. when you disable it, you can't turn it on again)
    9, // decimals
  )
  console.log(`mint: ${mintPubkey.toBase58()}`)
}

main()
