use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};


use crate::{constants::*, get_deposit_end_time, get_time};
use crate::errors::TarsStakingError;
use crate::state::*;
use crate::utils::{is_valid_deposit, transfer_tokens};


#[derive(Accounts)]
pub struct Stake<'info> {
    //Payer account (user account)
    #[account(mut)]
    pub user: Signer<'info>,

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


    #[account(
        mut,
        constraint = user_ata.mint == TARS_TOKEN.key() @TarsStakingError::InvalidTokenAccount,
        constraint = user_ata.owner == user.key() @TarsStakingError::UnauthorizedDepositAccount,  
    )]
    pub user_ata: Box<Account<'info, TokenAccount>>,


    #[account(
        mut,
        address = STAKING_POOL_VAULT_ADDRESS,
    )]
    pub staking_pool_vault: Box<Account<'info,TokenAccount>>,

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
    pub token_program: Program<'info, Token>
}

/// Stake function handler
/// Parameters:
/// - 'amount': The amount of tokens to stake.
/// - 'period_days': The lock period for the staking pool.
pub fn handler(ctx: Context<Stake>, amount: u64, period_days: u32) -> Result<()> {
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

    is_valid_deposit(amount, ctx.accounts.global_config.min_stake_amount)?;
    let stake_apy: u32 = ctx.accounts.global_config.apy_mapping.get_apy_for_days(period_days)
    .ok_or(error!(TarsStakingError::InvalidLockPeriod))?;

    transfer_tokens(
        amount,
        ctx.accounts.user_ata.to_account_info(),
        ctx.accounts.staking_pool_vault.to_account_info(),
        ctx.accounts.user.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
        None,
    )?;
    
    stake_deposit_receipt.stake_nonce = staker.nonce;

    // Update staker state
    staker.nonce += 1;
    staker.total_staked += amount;
    staker.active_deposits += 1;


    let start_time = get_time()?;
    let end_time = get_deposit_end_time(start_time, period_days)?;


    // Update stake deposit receipt state
    stake_deposit_receipt.staker = staker.key();
    stake_deposit_receipt.amount = amount;
    stake_deposit_receipt.apy = stake_apy;

    stake_deposit_receipt.start_time = start_time;
    stake_deposit_receipt.end_time = end_time;
    stake_deposit_receipt.lock_period = period_days;

    stake_deposit_receipt.active = true;


    // Update staking pool state
    staking_pool.total_staked += amount;

    emit!(LogStakeEvent {
        receipt: stake_deposit_receipt.key(),
        user: ctx.accounts.user.key(),
        staker: staker.key(),
        stake_nonce: stake_deposit_receipt.stake_nonce,
        amount,
        lock_period: stake_deposit_receipt.lock_period,
        stake_apy,
        start_time,
        end_time,
        staking_pool_total_staked: staking_pool.total_staked,
        active: true,
        last_claim_time: 0,
        last_base_apy_claim_time: 0,
    });

    Ok(())
}

/// Log the stake event
/// Parameters:
///     - user: user account
///     - staker: staker pda
///     - stake_nonce: stake id
///     - amount: amount staked
///     - lock_period: lock period of the stake
///     - stake_apy: staking period apy
///     - start_time: start stake timestamp
///     - end_time: end time stake timestamp
///     - staking_pool_total_staked: amount of tars staked in staking pool
///     - active: whther the stake deposit is active
///     - last_claimt_time: timestamp
///     - last_base_apy_claim_time: timestamp

#[event]
pub struct LogStakeEvent {
    pub receipt: Pubkey,
    pub user: Pubkey,
    pub staker: Pubkey,
    pub stake_nonce: u64,
    pub amount: u64,
    pub lock_period: u32,
    pub stake_apy: u32,
    pub start_time: i64,
    pub end_time: i64,
    pub staking_pool_total_staked: u64,
    pub active: bool,
    pub last_claim_time: i64,
    pub last_base_apy_claim_time: i64,
}


/// Log the creation of a staker
/// Parameters:
///     - user: user account
///     - staker: staker pda
///     - staking_pool: staking pool account
#[event]
pub struct LogCreateStakerEvent {
    pub user: Pubkey,
    pub staker: Pubkey,
    pub staking_pool: Pubkey,
}
