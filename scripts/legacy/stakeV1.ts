import * as anchor from '@coral-xyz/anchor'
import { clusterApiUrl, Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { AnchorProvider, Idl, Program, Wallet } from '@coral-xyz/anchor'
import * as TarsLegacyIDL from './legacy_tars_staking.json'
import path from 'path'

import dotenv from 'dotenv'

import { TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { createTokenAccount } from '../utils/accounts'
import { TarsStakingNftProgram } from './legacy_tars.types'

const TARS_V1_DEVNET_TOKEN = 'A9SyC9hNbdYuZ3ugVsKVudUgZKTDh5D11ZbyDGbhkwGG'

dotenv.config()

/***
 *   // Construcción de la instrucción
  const tx = await program.methods
    .stake(userAddr, stakeAmount, lockinPeriod)
    .accounts({
      payer: userAddr,
      stakingConfigAccount,
      userStakeAccount,
      userAuthoritySigner: null, // si no hay un signer diferente
      userTaiTokenAcc: userTaiTokenAccount,
      taiProgramVaultAcc,
      stakingStatsAccount,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();

pub struct Stake<'info> {
    //NOTE: enforce either user authority signer is the user addr or the payer is the user addr to
    //disallow another entity to force the user into a long stake period as a variant of a dos
    //attack
    #[account(mut,constraint= user_authority_signer.as_ref().map(|user| user.key()).unwrap_or(payer.key())==user_addr@TaiStakeError::UnauthorisedUser)]
    pub payer: Signer<'info>,

    ///Configuration Account PDA
    #[account(seeds=[STAKE_CONFIG_SEED],bump=staking_config_account.bump,constraint=stake_amount>=staking_config_account.minimum_stake_amount@error::TaiStakeError::InsufficientStakeAmount,
        constraint=lockin_period>=staking_config_account.minimum_lockin_period@error::TaiStakeError::LessThanMinimumLockinPeriod,constraint=clock_now().0>=staking_config_account.program_start_time@TaiStakeError::StakingHasNotStarted)]
    pub staking_config_account: Account<'info, StakingConfiguration>,

    //derive via user address
    #[account(init,payer=payer,seeds=[USER_STAKE_ACCOUNT_SEED,user_addr.as_ref()],bump,space=DISCRIMINATOR_BYTES_SIZE+UserStakeInfo::INIT_SPACE)]
    pub user_stake_account: Account<'info, UserStakeInfo>,


    //NOTE: if payer is not the user and some entity paying the tx cost.
    //NOTE : avoid passing this acc in the scenario payer is also the user tai token acc authority.
    pub user_authority_signer: Option<Signer<'info>>,

    #[account(mut,token::mint=tai_token_key::ID,token::authority =user_authority_signer.as_ref().unwrap_or(&payer).key(),constraint=user_tai_token_acc.amount>=stake_amount)]
    pub user_tai_token_acc: InterfaceAccount<'info, TokenAccount>,

    #[account(mut,constraint=tai_program_vault_acc.key()==tai_program_vault_key::ID)]
    pub tai_program_vault_acc: InterfaceAccount<'info, TokenAccount>,

    //acc to store exit fees
    #[account(mut ,seeds=[StakingStats::STAKING_STATS_SEED],bump=staking_stats_account.bump)]
    pub staking_stats_account: Account<'info, StakingStats>,
    
    pub system_program: Program<'info, System>,
    pub token_program: Interface<'info, TokenInterface>,
}
 */

const main = async (walletName: string, amount: number) => {
  console.log('Staking in Tars Legacy V1...')

  // connection
  const connection = new Connection(clusterApiUrl('devnet'), 'confirmed')

  const walletPath = path.join(__dirname, `../../keys/${walletName}.json`)
  const wallet = Keypair.fromSecretKey(Uint8Array.from(require(walletPath)))

  const poolToken = new PublicKey(TARS_V1_DEVNET_TOKEN)

  const provider = new AnchorProvider(connection, new Wallet(wallet), {})

  const idl = TarsLegacyIDL as Idl

  const program = new anchor.Program(idl, provider) as unknown as Program<TarsStakingNftProgram>

  const stakingConfigurationPda = PublicKey.findProgramAddressSync(
    [Buffer.from('tai_stake_config')],
    program.programId,
  )

  const stakingConfiguration = stakingConfigurationPda[0]

  console.log('STAKING CONFIGURATION')
  const fetchedStakingConfiguration = await program.account.stakingConfiguration.fetch(
    stakingConfiguration,
  )
  console.log(fetchedStakingConfiguration)

  const userStakeInfoPda = PublicKey.findProgramAddressSync(
    [Buffer.from('user_stake'), wallet.publicKey.toBuffer()],
    program.programId,
  )

  const userStakeInfo = userStakeInfoPda[0]

  const userTaiTokenAcc = await createTokenAccount({
    provider,
    mintPublicKey: poolToken,
    to: wallet.publicKey,
    payer: wallet,
    allowOffCurve: false,
  })

  const taiProgramVaultAccount = new PublicKey('HDACD5tVQgV2hQx738wKdNb4pZsSX9RAEW6iQW7DPoFL')

  const stakingStatsPda = PublicKey.findProgramAddressSync(
    [Buffer.from('staking_stats')],
    program.programId,
  )

  const stakingStats = stakingStatsPda[0]

  const multiplierAccountPda = PublicKey.findProgramAddressSync(
    [Buffer.from('multiplier_acc')],
    program.programId,
  )[0]

  const stakeAmount = amount * 10 ** 9 // 1 tai

  let tx: string
  try {
     tx = await program.methods
      .stake(new anchor.BN(stakeAmount), wallet.publicKey, 30)
      .accountsStrict({
        payer: wallet.publicKey,
        stakingConfigAccount: stakingConfiguration,
        userStakeAccount: userStakeInfo,
        userAuthoritySigner: null,
        userTaiTokenAcc: userTaiTokenAcc.address,
        taiProgramVaultAcc: taiProgramVaultAccount,
        stakingStatsAccount: stakingStats,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([wallet])
      .rpc()

  } catch {
     tx = await program.methods
      .increaseStakeOrLockin(new anchor.BN(stakeAmount), 30)
      .accountsStrict({
        stakingConfigAccount: stakingConfiguration,
        userStakeAccount: userStakeInfo,
        userAuthoritySigner: wallet.publicKey,
        userTaiTokenAcc: userTaiTokenAcc.address,
        taiProgramVaultAcc: taiProgramVaultAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
        stakingStatsAccount: stakingStats,
        multiplierAcc: multiplierAccountPda,
      })
      .signers([wallet])
      .rpc()
  }

  console.log('TX OK!')
  console.log(tx)
}

const args = process.argv || []
// eslint-disable-next-line @typescript-eslint/naming-convention
const [_node, _fname, walletName, stakeAmount] = args

main(walletName, parseInt(stakeAmount)).catch((err) => console.error(err))
