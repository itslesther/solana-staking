import {
  SystemProgram,
  Signer,
  PublicKey,
  Commitment,
  ConfirmOptions,
  AccountInfo,
} from '@solana/web3.js'
import { web3 } from '@coral-xyz/anchor'
const { Transaction, Keypair } = web3

import * as token from '@solana/spl-token'
import { BanksClient, BanksTransactionMeta, ProgramTestContext } from 'solana-bankrun'

/**
 * Creates a mint for the token program
 * @param banksClient - The banks client
 * @param payer - The payer of the transaction
 * @param mintAuthority - The mint authority of the mint
 * @param freezeAuthority - The freeze authority of the mint
 * @param decimals - The number of decimals of the mint
 * @param keypair - The keypair to create the mint
 * @param programId - The program id of the token program
 * @returns The public key of the mint
 */
export async function createMintBankRun(
  banksClient: BanksClient,
  payer: web3.Keypair,
  mintAuthority: PublicKey,
  freezeAuthority: PublicKey | null,
  decimals: number,
  keypair = Keypair.generate(),
  programId = token.TOKEN_PROGRAM_ID,
): Promise<PublicKey> {
  let rent = await banksClient.getRent()

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: keypair.publicKey,
      space: token.MINT_SIZE,
      lamports: Number(await rent.minimumBalance(BigInt(token.MINT_SIZE))),
      programId: token.TOKEN_PROGRAM_ID,
    }),
    token.createInitializeMint2Instruction(
      keypair.publicKey,
      decimals,
      mintAuthority,
      freezeAuthority,
      programId,
    ),
  )
  ;[tx.recentBlockhash] = (await banksClient.getLatestBlockhash())!
  tx.sign(payer, keypair)

  await banksClient.processTransaction(tx)

  return keypair.publicKey
}

/**
 * Creates an account for the token program
 * @param banksClient - The banks client
 * @param payer - The payer of the transaction
 * @param mint - The mint of the token
 * @param owner - The owner of the account
 * @param keypair - The keypair to create the account
 * @param confirmOptions - The confirm options
 * @param programId - The program id of the token program
 * @returns The public key of the account
 */
export async function createAccountBankRun(
  banksClient: BanksClient,
  payer: Signer,
  mint: PublicKey,
  owner: PublicKey,
  keypair?: web3.Keypair,
  confirmOptions?: ConfirmOptions,
  programId = token.TOKEN_PROGRAM_ID,
): Promise<PublicKey> {
  let rent = await banksClient.getRent()
  // If a keypair isn't provided, create the associated token account and return its address
  if (!keypair) {
    return await createAssociatedTokenAccountBankRun(banksClient, payer, mint, owner, programId)
  }

  // Otherwise, create the account with the provided keypair and return its public key
  const mintState = await getMintBankRun(banksClient, mint, confirmOptions?.commitment, programId)
  const space = token.getAccountLenForMint(mintState)

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: keypair.publicKey,
      space,
      lamports: Number(await rent.minimumBalance(BigInt(space))) * 10,
      programId,
    }),
    token.createInitializeAccountInstruction(keypair.publicKey, mint, owner, programId),
  )
  ;[tx.recentBlockhash] = (await banksClient.getLatestBlockhash())!
  tx.sign(payer, keypair)

  await banksClient.processTransaction(tx)

  return keypair.publicKey
}

/**
 * Creates an associated token account for the token program
 * @param banksClient - The banks client
 * @param payer - The payer of the transaction
 * @param mint - The mint of the token
 * @param owner - The owner of the account
 * @param programId - The program id of the token program
 * @param associatedTokenProgramId - The program id of the associated token program
 * @returns The public key of the associated token account
 */
export async function createAssociatedTokenAccountBankRun(
  banksClient: BanksClient,
  payer: Signer,
  mint: PublicKey,
  owner: PublicKey,
  programId = token.TOKEN_PROGRAM_ID,
  associatedTokenProgramId = token.ASSOCIATED_TOKEN_PROGRAM_ID,
): Promise<PublicKey> {
  const associatedToken = token.getAssociatedTokenAddressSync(
    mint,
    owner,
    true,
    programId,
    associatedTokenProgramId,
  )

  const tx = new Transaction().add(
    token.createAssociatedTokenAccountInstruction(
      payer.publicKey,
      associatedToken,
      owner,
      mint,
      programId,
      associatedTokenProgramId,
    ),
  )

  ;[tx.recentBlockhash] = (await banksClient.getLatestBlockhash())!
  tx.sign(payer)

  await banksClient.processTransaction(tx)

  return associatedToken
}

/**
 * Gets a mint for the token program
 * @param banksClient - The banks client
 * @param address - The address of the mint
 * @param commitment - The commitment of the mint
 * @param programId - The program id of the token program
 * @returns The mint account
 */
export async function getMintBankRun(
  banksClient: BanksClient,
  address: PublicKey,
  commitment?: Commitment,
  programId = token.TOKEN_PROGRAM_ID,
): Promise<token.Mint> {
  const info = await banksClient.getAccount(address, commitment)
  return token.unpackMint(address, info as AccountInfo<Buffer>, programId)
}

// `mintTo` without the mintAuthority signer
// uses bankrun's special `setAccount` function
export async function mintToOverrideBankRun(
  context: ProgramTestContext,
  destination: PublicKey,
  amount: bigint,
) {
  const banksClient = context.banksClient

  const existingAccount = await getAccountBankRun(banksClient, destination)
  const { mint, owner } = existingAccount

  const accData = Buffer.alloc(token.ACCOUNT_SIZE)
  token.AccountLayout.encode(
    {
      mint,
      owner,
      amount,
      delegateOption: 0,
      delegate: PublicKey.default,
      delegatedAmount: BigInt(0),
      state: 1,
      isNativeOption: 0,
      isNative: BigInt(0),
      closeAuthorityOption: 0,
      closeAuthority: PublicKey.default,
    },
    accData,
  )

  await context.setAccount(destination, {
    data: accData,
    executable: false,
    lamports: 1_000_000_000,
    owner: token.TOKEN_PROGRAM_ID,
  })
}

/**
 * Mints to a destination for the token program
 * @param banksClient - The banks client
 * @param payer - The payer of the transaction
 * @param mint - The mint of the token
 * @param destination - The destination of the token
 * @param mintAuthority - The mint authority of the token
 * @param amount - The amount of the token
 * @param programId - The program id of the token program
 * @returns The transaction meta
 */
export async function mintToBankRun(
  banksClient: BanksClient,
  payer: web3.Keypair, // Fee payer
  mint: PublicKey,
  destination: PublicKey,
  mintAuthority: web3.Keypair, // Mint authority
  amount: number | bigint,
  programId = token.TOKEN_PROGRAM_ID,
): Promise<BanksTransactionMeta> {
  const tx = new Transaction().add(
    token.createMintToInstruction(
      mint,
      destination,
      mintAuthority.publicKey,
      amount,
      [],
      programId,
    ),
  )
  ;[tx.recentBlockhash] = (await banksClient.getLatestBlockhash())!
  tx.feePayer = payer.publicKey
  tx.sign(payer, mintAuthority) // Sign with both

  return await banksClient.processTransaction(tx)
}

export async function transferBankRun(
  banksClient: BanksClient,
  payer: Signer,
  source: PublicKey,
  destination: PublicKey,
  owner: PublicKey | Signer,
  amount: number | bigint,
  multiSigners: Signer[] = [],
  programId = token.TOKEN_PROGRAM_ID,
): Promise<BanksTransactionMeta> {
  const [ownerPublicKey, signers] = getSignersBankRun(owner, multiSigners)

  const tx = new Transaction().add(
    token.createTransferInstruction(
      source,
      destination,
      ownerPublicKey,
      amount,
      multiSigners,
      programId,
    ),
  )
  ;[tx.recentBlockhash] = (await banksClient.getLatestBlockhash())!
  tx.sign(payer, ...signers)

  return await banksClient.processTransaction(tx)
}

export function getSignersBankRun(
  signerOrMultisig: Signer | PublicKey,
  multiSigners: Signer[],
): [PublicKey, Signer[]] {
  return signerOrMultisig instanceof PublicKey
    ? [signerOrMultisig, multiSigners]
    : [signerOrMultisig.publicKey, [signerOrMultisig]]
}

export async function getAccountBankRun(
  banksClient: BanksClient,
  address: PublicKey,
  commitment?: Commitment,
  programId = token.TOKEN_PROGRAM_ID,
): Promise<token.Account> {
  const info = await banksClient.getAccount(address, commitment)
  return token.unpackAccount(address, info as AccountInfo<Buffer>, programId)
}
