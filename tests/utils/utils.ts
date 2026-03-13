import { Provider } from '@coral-xyz/anchor'
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'
import { BanksClient, BanksTransactionResultWithMeta } from 'solana-bankrun'

/**
 * @dev Airdrop SOL to target
 * @param provider - Provider
 * @param target - Target public key
 * @param lamps - Amount of SOL to airdrop
 * @returns - Transaction signature
 */
export const airdropSol = async (
  provider: Provider,
  target: PublicKey,
  lamps: number = LAMPORTS_PER_SOL,
): Promise<string> => {
  const txSignature: string = await provider.connection.requestAirdrop(target, lamps)
  await provider.connection.confirmTransaction(txSignature)
  return txSignature
}

/**
 * @dev Create and process solana transaction
 * @param client
 * @param payer
 * @param instruction
 * @param additionalSigners
 * @returns
 */
export const createAndProcessTransaction = async (
  client: BanksClient,
  payer: Keypair,
  instruction: TransactionInstruction,
  additionalSigners: Keypair[] = [],
): Promise<BanksTransactionResultWithMeta> => {
  const tx = new Transaction()
  const [latestBlockhash] = await client.getLatestBlockhash()

  tx.recentBlockhash = latestBlockhash
  tx.add(instruction)
  tx.feePayer = payer.publicKey
  tx.sign(payer, ...additionalSigners)

  return await client.tryProcessTransaction(tx)
}
