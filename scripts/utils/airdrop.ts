const SOLANA = require('@solana/web3.js')
const { Connection, PublicKey, LAMPORTS_PER_SOL, clusterApiUrl } = SOLANA
const SOLANA_CONNECTION = new Connection(
  'https://fabled-compatible-seed.solana-testnet.quiknode.pro/0b0cda34648942f86c34b16d34e4247cebfb4387',
)
const WALLET_ADDRESS = '6FUardaVK7Ph2nDWAYKtY5BXSWndJoJ1YaWdXeUSEX4a' //👈 Replace with your wallet address
const AIRDROP_AMOUNT = 2 * LAMPORTS_PER_SOL // 1 SOL

;(async () => {
  console.log(`Requesting airdrop for ${WALLET_ADDRESS}`)

  const signature = await SOLANA_CONNECTION.requestAirdrop(
    new PublicKey(WALLET_ADDRESS),
    AIRDROP_AMOUNT,
  )

  console.log(`Tx Complete: https://explorer.solana.com/tx/${signature}?cluster=devnet`)
})()
