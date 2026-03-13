#![allow(clippy::bool_comparison)]
use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::errors::TarsStakingError;
use crate::utils::{get_claim_amount, get_penalty_amount, get_penalty_rate, transfer_tokens};
use crate::{check_token_balance, constants::*};
use crate::{get_time, state::*};

#[derive(Accounts)]
#[instruction(
    nonce: u64,
)]
pub struct Unstake<'info> {
    #[account(signer, mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [
            STAKER_TAG.as_bytes(),
            user.key().as_ref(),
            staking_pool.key().as_ref()
        ],
        bump,
        constraint = staker.is_initialized == true @TarsStakingError::StakerNotInitialized,
        constraint = staker.authority == user.key() @TarsStakingError::UnauthorizedStaker
    )]
    pub staker: Box<Account<'info, Staker>>,

    #[account(
        mut,
        seeds = [
            STAKE_DEPOSIT_RECEIPT_TAG.as_bytes(),
            staker.key().as_ref(),
            staking_pool.key().as_ref(),
            &nonce.to_le_bytes()
        ],
        bump,
        constraint = stake_deposit_receipt.staker == staker.key(),
        constraint = stake_deposit_receipt.stake_nonce == nonce @TarsStakingError::InvalidNonce
    )]
    pub stake_deposit_receipt: Account<'info, StakeDepositReceipt>,

    #[account(
        mut,
        constraint = user_rewards_ata.mint == TARS_TOKEN.key(),
        constraint = user_rewards_ata.owner == user.key(),
    )]
    pub user_rewards_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = staking_pool_ata.mint == TARS_TOKEN.key(),
        constraint = staking_pool_ata.owner == global_config.key()
    )]
    pub staking_pool_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = reward_pool_ata.mint == TARS_TOKEN.key(),
        constraint = reward_pool_ata.owner == staking_pool.key()
    )]
    pub reward_pool_ata: Box<Account<'info, TokenAccount>>,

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

/// Unstake instruction handler
/// Parameters:
/// - 'nonce': The nonce of the stake deposit receipt.
pub fn handler(ctx: Context<Unstake>, _nonce: u64) -> Result<()> {
    let global_config = &mut ctx.accounts.global_config;
    let staker = &mut ctx.accounts.staker;
    let staking_pool = &mut ctx.accounts.staking_pool;
    let stake_deposit_receipt = &mut ctx.accounts.stake_deposit_receipt;

    let staking_pool_ata = &mut ctx.accounts.staking_pool_ata;

    // Check over stake deposit receipt to check penalty

    // Stake deposit receipt not active
    if !stake_deposit_receipt.active {
        return Err(error!(TarsStakingError::StakeDepositReceiptNotActive));
    }

    // Stake deposit receipt nonce is greater than current staker nonce
    if stake_deposit_receipt.stake_nonce >= staker.nonce {
        return Err(error!(TarsStakingError::InvalidNonce));
    }

    let now = get_time()?;
    let stake_deposit_receipt_end_time = stake_deposit_receipt.end_time;

    // Check if the user has rewards to claim
    let claim_amount = get_claim_amount(stake_deposit_receipt, global_config)?;

    // User has remaining rewards to claim and is in time to claim
    if claim_amount > 0 && now > stake_deposit_receipt_end_time {
        return Err(error!(TarsStakingError::RemainingRewardsToClaim));
    }

    // User has unstaked partially but still has rewards to claim
    if stake_deposit_receipt.unstaked_amount > 0 && claim_amount > 0 {
        // Check if the user has rewards to claim
        return Err(error!(TarsStakingError::RemainingRewardsToClaim));
    }

    // Check if penalty rate is met
    let penalty_rate = get_penalty_rate(stake_deposit_receipt_end_time, global_config)?;

    let unstake_penalty_amount: u64 =
        get_penalty_amount(stake_deposit_receipt.amount, penalty_rate)?;

    let unstake_amount: u64 = stake_deposit_receipt.amount - unstake_penalty_amount;

    check_token_balance(staking_pool_ata, unstake_amount)?;

    let global_config_seeds = &[GLOBAL_CONFIG_TAG.as_bytes(), &[GLOBAL_CONFIG_BUMP]];
    let global_config_signer = &[&global_config_seeds[..]];

    // Transfer unstake amount to user rewards ata
    transfer_tokens(
        unstake_amount,
        staking_pool_ata.to_account_info(),
        ctx.accounts.user_rewards_ata.to_account_info(),
        global_config.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
        Some(global_config_signer),
    )?;

    if unstake_penalty_amount > 0 {
        // Transfer penalty amount to reward pool ata
        transfer_tokens(
            unstake_penalty_amount,
            staking_pool_ata.to_account_info(),
            ctx.accounts.reward_pool_ata.to_account_info(),
            global_config.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            Some(global_config_signer),
        )?;
    }

    // Update states
    let unstake_deposit_amount = stake_deposit_receipt.amount;

    staker.update_staker(None, Some(unstake_deposit_amount), Some(true))?;

    stake_deposit_receipt.update_deposit(Some(unstake_deposit_amount), Some(false), Some(true))?;

    staking_pool.total_staked -= unstake_deposit_amount;

    emit!(LogUnstakeEvent {
        receipt: stake_deposit_receipt.key(),
        user: ctx.accounts.user.key(),
        staker: staker.key(),
        staking_pool: staking_pool.key(),
        unstake_amount,
        penalty_rate: global_config.penalty_rate,
        stake_nonce: stake_deposit_receipt.stake_nonce,
        active: stake_deposit_receipt.active,
        last_claim_time: stake_deposit_receipt.last_claim_time,
    });

    Ok(())
}

/// Log the unstake event
/// Parameters:
///     - user: user account
///     - staker: staker pda
///     - staking_pool: staking pool account
///     - unstake_amount: unstaked amount
///     - penalty_rate: penalty rate applied if any
///     - deposit_nonce: deposit id
#[event]
pub struct LogUnstakeEvent {
    pub receipt: Pubkey,
    pub user: Pubkey,
    pub staker: Pubkey,
    pub staking_pool: Pubkey,
    pub unstake_amount: u64,
    pub penalty_rate: u64,
    pub stake_nonce: u64,
    pub active: bool,
    pub last_claim_time: i64,
}