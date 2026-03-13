import { PublicKey } from '@solana/web3.js'

export interface AccountMetaData {
  pubkey: PublicKey
  isSigner: boolean
  isWritable: boolean
}

export interface InstructionData {
  programId: PublicKey
  accounts: AccountMetaData[]
  data: Buffer
}

export interface ProposalTransaction {
  proposal: PublicKey
  instructionIndex: number
  instruction: InstructionData
}
