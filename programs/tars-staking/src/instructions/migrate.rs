use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::errors::TarsStakingError;
use crate::instructions::{LogCreateStakerEvent, LogStakeEvent};
use crate::state::*;
use crate::utils::{is_valid_deposit, transfer_tokens};
use crate::{constants::*, get_deposit_end_time};

#[derive(Accounts)]
pub struct MigrateStakePosition<'info> {
    /// Payer account (user account)
    #[account(mut)]
    pub user: Signer<'info>,

    /// Migrator PDA
    #[account(address= LEGACY_TARS_MIGRATOR_PDA)]
    pub migrator_pda: Signer<'info>,

    /// Staker PDA
    #[account(
        init_if_needed,
        seeds = [
            STAKER_TAG.as_bytes(),
            user.key().as_ref(),
            staking_pool.key().as_ref()
        ],
        bump,
        payer = user,
        space = DISCRIMINATOR_LENGTH + Staker::INIT_SPACE
    )]
    pub staker: Account<'info, Staker>,

    /// Migrator tars vault
    /// Where the stake of the user migrating resides
    #[account(
        mut,
        token::authority = migrator_pda
    )]
    pub migrator_tars_vault: Box<Account<'info, TokenAccount>>,

    /// Pool vault account
    #[account(
        mut,
        address = STAKING_POOL_VAULT_ADDRESS,
    )]
    pub staking_pool_vault: Box<Account<'info, TokenAccount>>,

    /// Stake deposit receipt PDA that will created once the user stakes into the contract
    #[account(
        init,
        payer = user,
        seeds = [
            STAKE_DEPOSIT_RECEIPT_TAG.as_bytes(),
            staker.key().as_ref(),
            staking_pool.key().as_ref(),
            &staker.nonce.to_le_bytes()
        ],
        bump,
        space = DISCRIMINATOR_LENGTH + StakeDepositReceipt::INIT_SPACE,
    )]
    pub stake_deposit_receipt: Account<'info, StakeDepositReceipt>,

    /// Staking pool pda
    #[account(
        mut,
        address = STAKING_POOL_ADDRESS,
    )]
    pub staking_pool: Account<'info, StakingPool>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

//NOTE: : lockin period is in days not seconds
/// Migrate from v1 to v2 handler
/// Parameters:
/// - 'existing_stake_amount': The amount of tokens to migrate.
/// - 'period_days': The lock period for the staking pool.
/// - 'start_time': The start time of the existing stake.
/// - 'last_claim_time': The last claim time of the existing stake on the legacy program.
pub fn handler(
    ctx: Context<MigrateStakePosition>,
    existing_stake_amount: u64,
    period_days: u32,
    start_time: i64,
    last_claim_time: i64,
) -> Result<()> {
    if ctx.accounts.global_config.is_program_ended {
        return Err(error!(TarsStakingError::ProgramEnded));
    }

    let staker = &mut ctx.accounts.staker;

    if !staker.is_initialized {
        **staker = Staker {
            authority: ctx.accounts.user.key(),
            staking_pool: ctx.accounts.staking_pool.key(),
            is_initialized: true,
            ..Default::default()
        };

        emit!(LogCreateStakerEvent {
            user: ctx.accounts.user.key(),
            staker: staker.key(),
            staking_pool: ctx.accounts.staking_pool.key(),
        });
    }

    let stake_deposit_receipt = &mut ctx.accounts.stake_deposit_receipt;
    let staking_pool = &mut ctx.accounts.staking_pool;

    is_valid_deposit(existing_stake_amount, ctx.accounts.global_config.min_stake_amount)?;
    let stake_apy: u32 = ctx
        .accounts
        .global_config
        .apy_mapping
        .get_apy_for_days(period_days)
        .ok_or(error!(TarsStakingError::InvalidLockPeriod))?;

    transfer_tokens(
        existing_stake_amount,
        ctx.accounts.migrator_tars_vault.to_account_info(),
        ctx.accounts.staking_pool_vault.to_account_info(),
        ctx.accounts.migrator_pda.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
        None,
    )?;

    stake_deposit_receipt.stake_nonce = staker.nonce;

    // Update staker state
    staker.nonce += 1;
    staker.total_staked += existing_stake_amount;
    staker.active_deposits += 1;

    // let start_time = get_time()?;
    let end_time = get_deposit_end_time(start_time, period_days)?;

    // Update stake deposit receipt state
    stake_deposit_receipt.staker = staker.key();
    stake_deposit_receipt.amount = existing_stake_amount;
    stake_deposit_receipt.apy = stake_apy;

    stake_deposit_receipt.start_time = start_time;
    stake_deposit_receipt.end_time = end_time;
    stake_deposit_receipt.lock_period = period_days;
    stake_deposit_receipt.last_claim_time = last_claim_time;

    stake_deposit_receipt.active = true;

    // Update staking pool state
    staking_pool.total_staked += existing_stake_amount;

    emit!(LogStakeEvent {
        receipt: stake_deposit_receipt.key(),
        user: ctx.accounts.user.key(),
        staker: staker.key(),
        stake_nonce: staker.nonce,
        amount: existing_stake_amount,
        lock_period: stake_deposit_receipt.lock_period,
        stake_apy,
        start_time,
        end_time,
        staking_pool_total_staked: staking_pool.total_staked,
        active: true,
        last_claim_time,
        last_base_apy_claim_time: 0,
    });

    Ok(())
}
