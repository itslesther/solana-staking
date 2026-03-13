#![allow(clippy::bool_comparison)]

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::errors::TarsStakingError;
use crate::state::*;
use crate::utils::{
    calculate_claim_amount, check_token_balance, get_unstake_penalty_amount, transfer_tokens,
};

/// Claim instruction
#[derive(Accounts)]
#[instruction(
    nonce: u64
)]
pub struct Claim<'info> {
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
        constraint = stake_deposit_receipt.staker == staker.key() @TarsStakingError::UnauthorizedStaker,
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
        constraint = reward_pool_ata.mint == TARS_TOKEN.key(),
        constraint = reward_pool_ata.owner == staking_pool.key()
    )]
    pub reward_pool_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = staking_pool_ata.mint == TARS_TOKEN.key(),
        constraint = staking_pool_ata.owner == global_config.key()
    )]
    pub staking_pool_ata: Box<Account<'info, TokenAccount>>,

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

/// Claim handler function
/// - Params:
///     - _nonce: used only for instruction state.
///     - action: action to execute. Please see ClaimAction struct.
pub fn handler(ctx: Context<Claim>, _nonce: u64, action: ClaimAction) -> Result<()> {
    let reward_pool_ata = &mut ctx.accounts.reward_pool_ata;
    let staking_pool_ata = &mut ctx.accounts.staking_pool_ata;

    let global_config = &mut ctx.accounts.global_config;
    let staker = &mut ctx.accounts.staker;
    let staking_pool = &mut ctx.accounts.staking_pool;

    let stake_deposit_receipt = &mut ctx.accounts.stake_deposit_receipt;

    // Check if the stake deposit receipt is active
    if !stake_deposit_receipt.active {
        return Err(error!(TarsStakingError::StakeDepositReceiptNotActive));
    }

    let amount_to_claim: u64 = calculate_claim_amount(stake_deposit_receipt, global_config)?;

    require!(amount_to_claim > 0, TarsStakingError::NoRewardsToClaim);

    check_token_balance(reward_pool_ata, amount_to_claim)?;

    let token = TARS_TOKEN.key();

    // SIGNER SEEDS
    let staking_pool_seeds = &[
        STAKE_POOL_TAG.as_bytes(),
        token.as_ref(),
        &[STAKING_POOL_BUMP],
    ];
    let global_config_seeds = &[GLOBAL_CONFIG_TAG.as_bytes(), &[GLOBAL_CONFIG_BUMP]];

    // SIGNERS
    let staking_pool_signer = &[&staking_pool_seeds[..]];
    let global_config_signer = &[&global_config_seeds[..]];

    match action {
        ClaimAction::ClaimAndEnd => {
            // Ensure staking pool has enough tokens to unstake
            check_token_balance(staking_pool_ata, stake_deposit_receipt.amount)?;

            // Transfer rewards to user rewards ata
            transfer_tokens(
                amount_to_claim,
                reward_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                staking_pool.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(staking_pool_signer),
            )?;

            let stake_decrease = stake_deposit_receipt.amount;

            // Check if there´s any penalty rate for unstake
            let unstake_penalty_amount =
                get_unstake_penalty_amount(stake_deposit_receipt, global_config, None)?;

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

            // Transfer stake to user rewards ata (unstake)
            transfer_tokens(
                stake_deposit_receipt.amount - unstake_penalty_amount,
                staking_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                global_config.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(global_config_signer),
            )?;

            staker.update_staker(Some(amount_to_claim), Some(stake_decrease), Some(true))?;

            let stake_deposit_amount = stake_deposit_receipt.amount;
            stake_deposit_receipt.update_deposit(
                Some(stake_deposit_amount),
                Some(false),
                Some(true),
            )?;

            staking_pool.update_reward_pool(amount_to_claim)?;
            staking_pool.total_staked -= stake_decrease;
        }
        ClaimAction::ClaimOnly => {
            // Transfer rewards to user rewards ata
            transfer_tokens(
                amount_to_claim,
                reward_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                staking_pool.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(staking_pool_signer),
            )?;

            staker.update_staker(Some(amount_to_claim), None, None)?;
            staking_pool.update_reward_pool(amount_to_claim)?;
            stake_deposit_receipt.update_deposit(None, None, Some(true))?;
        }
        ClaimAction::ClaimAndPartialUnStake(partial_unstake) => {
            if partial_unstake == 0 {
                return Err(error!(TarsStakingError::InvalidPartialUnstakeAmount));
            }

            // Check if the sum of the already unstaked amount and the new unstake exceeds the total stake deposit
            let is_exceeding_total = partial_unstake + stake_deposit_receipt.unstaked_amount
                > stake_deposit_receipt.amount;

            if is_exceeding_total {
                return Err(error!(TarsStakingError::InvalidPartialUnstakeAmount));
            }

            // Ensure staking pool has enough tokens to unstake
            check_token_balance(staking_pool_ata, partial_unstake)?;

            // Transfer rewards to user rewards ata
            transfer_tokens(
                amount_to_claim,
                reward_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                staking_pool.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(staking_pool_signer),
            )?;

            let remaining_stake_amount =
                stake_deposit_receipt.amount - stake_deposit_receipt.unstaked_amount;

            // Check if there´s any penalty rate for unstake
            let unstake_penalty_amount = get_unstake_penalty_amount(
                stake_deposit_receipt,
                global_config,
                Some(remaining_stake_amount),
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
            // Transfer stake (unstake)
            transfer_tokens(
                partial_unstake - unstake_penalty_amount,
                staking_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                global_config.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(global_config_signer),
            )?;

            let stake_decrease = partial_unstake;

            // If partial unstake is equal to total stake deposit then the stake deposit is no longer active
            let deactivate_stake_deposit = if partial_unstake
                + stake_deposit_receipt.unstaked_amount
                == stake_deposit_receipt.amount
            {
                Some(true)
            } else {
                Some(false)
            };

            staker.update_staker(
                Some(amount_to_claim),
                Some(stake_decrease),
                deactivate_stake_deposit,
            )?;

            stake_deposit_receipt.update_deposit(
                Some(stake_decrease),
                Some(!deactivate_stake_deposit.unwrap()),
                Some(true),
            )?;

            staking_pool.update_reward_pool(amount_to_claim)?;
            staking_pool.total_staked -= stake_decrease;
        }
        ClaimAction::ClaimPartial(partial_claim) => {
            if partial_claim == 0 {
                return Err(error!(TarsStakingError::InvalidRewardsToClaim));
            }

            // Ensure partial claim is up to amount to claim
            require!(partial_claim <= amount_to_claim, TarsStakingError::InvalidRewardsToClaim);

            // Transfer rewards to user rewards ata
            transfer_tokens(
                partial_claim,
                reward_pool_ata.to_account_info(),
                ctx.accounts.user_rewards_ata.to_account_info(),
                staking_pool.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
                Some(staking_pool_signer),
            )?;

            stake_deposit_receipt.accumulated_rewards = amount_to_claim
                .checked_sub(partial_claim)
                .ok_or(TarsStakingError::InvalidRewardsToClaim)?;

            staker.update_staker(Some(partial_claim), None, None)?;
            staking_pool.update_reward_pool(partial_claim)?;

            stake_deposit_receipt.update_deposit(
                None,
                None,
                if partial_claim == amount_to_claim {
                    Some(true)
                } else {
                    None
                },
            )?;
        }
    }

    emit!(LogClaimEvent {
        receipt: stake_deposit_receipt.key(),
        user: ctx.accounts.user.key(),
        staker: staker.key(),
        staking_pool: ctx.accounts.staking_pool.key(),
        amount_to_claim,
        action,
        stake_nonce: stake_deposit_receipt.stake_nonce,
        active: stake_deposit_receipt.active,
        last_claim_time: stake_deposit_receipt.last_claim_time,
        last_base_apy_claim_time: stake_deposit_receipt.last_base_apy_claim_time,
        accumulated_rewards: stake_deposit_receipt.accumulated_rewards,
        unstaked_amount: stake_deposit_receipt.unstaked_amount,
    });

    Ok(())
}

/// Log the claim event
/// Parameters:
///     - user: user account
///     - staker: staker pda
///     - staking_pool: staking pool account
///     - amount_to_claim:
///     - action: ClaimAction that the user decides to call
///     - stake_nonce: stake deposit id
///     - active: whether the stake deposit is still active
///     - last_claim_time: timestamp of the last claim
///     - last_base_apy_claim_time: last time base apy rewards
#[event]
pub struct LogClaimEvent {
    pub receipt: Pubkey,
    #[index]
    pub user: Pubkey,
    #[index]
    pub staker: Pubkey,
    #[index]
    pub staking_pool: Pubkey,
    pub amount_to_claim: u64,
    pub action: ClaimAction,
    pub stake_nonce: u64,
    pub active: bool,
    pub last_claim_time: i64,
    pub last_base_apy_claim_time: i64,
    pub accumulated_rewards: u64,
    pub unstaked_amount: u64,
}
