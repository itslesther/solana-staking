import * as anchor from '@coral-xyz/anchor'
import { createMint, getAccount, mintTo } from '@solana/spl-token'
import { Connection, Keypair, PublicKey } from '@solana/web3.js'

/**
 * @dev Creates a new token
 * @param connection - The connection to the Solana network
 * @param authority - The keypair of the authority
 * @param decimals - The number of decimals of the token
 * @returns The public key of the mint
 */
export const createToken = async (
  connection: Connection,
  authority: anchor.Wallet,
  decimals: number,
) => {
  const mint = await createMint(
    connection,
    authority.payer,
    authority.publicKey,
    authority.publicKey,
    decimals,
  )
  return mint
}

/**
 * @dev Mints tokens to a token account
 * @param connection - The connection to the Solana network
 * @param mintSigner - The keypair of the mint signer
 * @param mintAddress - The public key of the mint
 * @param ata_destination - The public key of the token account
 * @param mintAuthority - The keypair of the mint authority
 * @param amount - The amount of tokens to mint
 */
export const mintTokens = async (
  connection: Connection,
  mintSigner: Keypair,
  mintAddress: PublicKey,
  ata_destination: PublicKey,
  mintAuthority: Keypair,
  amount: number,
) => {
  try {
    await mintTo(connection, mintSigner, mintAddress, ata_destination, mintAuthority, amount)
  } catch (error) {
    console.log(error)
  }
}

/**
 * @dev Gets the token account balance
 * @param connection - The connection to the Solana network
 * @param ataPublicKey - The public key of the token account
 * @returns The balance of the token account
 */
export const getTokenAccountBalance = async (
  connection: Connection,
  ataPublicKey: PublicKey,
): Promise<String> => {
  const tokenAccount = await getAccount(connection, ataPublicKey)
  return tokenAccount.amount.toString()
}

/**
 * @dev Formats the token amount to the correct format
 * @param amount - The amount of tokens
 * @param decimals - The number of decimals of the token
 * @returns The formatted token amount
 */
export const getFormattedTokenAmount = (amount: number, decimals: number): anchor.BN => {
  return new anchor.BN(amount * 10 ** decimals)
}

/**
 * @dev Parses the token amount to the correct format
 * @param amount - The amount of tokens
 * @param decimals - The number of decimals of the token
 * @returns The parsed token amount
 */
export const parseTokenAmount = (amount: string, decimals: number): number => {
  return Number(amount) / 10 ** decimals
}
