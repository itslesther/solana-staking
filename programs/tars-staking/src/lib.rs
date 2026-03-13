use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod state;
pub mod utils;

use crate::{instructions::*, state::ClaimAction, utils::*};

declare_id!("9sq8ALKwpy5P31Zg4wnSwRKJPLPuVAmzcAdorQT3WSHx");

#[program]
pub mod tars_staking {
    use super::*;

    //////////////////////////////// ADMIN FUNCTIONS ////////////////////////////////

    /// Create global config
    /// This is the first account that is created when the program is initialized.
    /// It contains the configuration for all the staking pools.
    /// Parameters:
    /// - 'min_stake_amount': The minimum amount of tokens that can be staked.
    /// - 'one_month_apy': The APY for 1 month.
    /// - 'six_months_apy': The APY for 6 months.
    /// - 'one_year_apy': The APY for 1 year.
    /// - 'penalty_rate': The penalty rate for the staking pool.
    pub fn create_global_config(
        ctx: Context<CreateGlobalConfig>,
        min_stake_amount: u64,
        one_month_apy: u32,
        six_months_apy: u32,
        one_year_apy: u32,
        base_apy: u32,
        penalty_rate: u64,
    ) -> Result<()> {
        create_global_config::handler(
            ctx,
            min_stake_amount,
            one_month_apy,
            six_months_apy,
            one_year_apy,
            base_apy,
            penalty_rate,
        )
    }

    /// Set global config authority
    /// This is the authority that can update the global config.
    /// Parameters:
    /// - 'new_authority': The new authority.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn set_global_config_authority(
        ctx: Context<SetGlobalConfigAuthority>,
        new_authority: Pubkey,
    ) -> Result<()> {
        ctx.accounts.set_global_config_authority(new_authority)
    }

    /// Accept global config authority
    /// This is the new authority that can accept the global config authority.
    pub fn accept_global_config_authority(ctx: Context<AcceptGlobalConfigAuthority>) -> Result<()> {
        ctx.accounts.accept_global_config_authority()
    }

    /// Set global config paused state
    /// This is the state of the global config.
    /// Parameters:
    /// - 'new_paused_state': The new paused state.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn set_global_config_paused_state(
        ctx: Context<ChangeGlobalConfigPausedState>,
    ) -> Result<()> {
        ctx.accounts.set_global_config_paused_state()
    }

    /// Update global config
    /// This is the configuration of the global config.
    /// Parameters:
    /// - 'min_stake_amount': The minimum amount of tokens that can be staked.
    /// - 'one_month_apy': The APY for 1 month.
    /// - 'six_months_apy': The APY for 6 months.
    /// - 'one_year_apy': The APY for 1 year.
    /// - 'base_apy': The base APY for the staking pool.
    /// - 'penalty_rate': The penalty rate for the staking pool.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn update_global_config(
        ctx: Context<UpdateGlobalConfig>,
        min_stake_amount: u64,
        one_month_apy: u32,
        six_months_apy: u32,
        one_year_apy: u32,
        base_apy: u32,
        penalty_rate: u64,
    ) -> Result<()> {
        ctx.accounts.update_global_config(
            min_stake_amount,
            one_month_apy,
            six_months_apy,
            one_year_apy,
            base_apy,
            penalty_rate,
        )
    }

    /// Create staking pool
    /// This is the staking pool that is created when a user stakes tokens.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn create_staking_pool(ctx: Context<CreateStakingPool>) -> Result<()> {
        create_staking_pool::handler(ctx)
    }

    /// Update staking pool penalty rate
    /// This is the penalty rate for the staking pool.
    /// Parameters:
    /// - 'new_penalty_rate': The new penalty rate.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn update_staking_pool_penalty_rate(
        ctx: Context<UpdateStakingPoolPenaltyRate>,
        new_penalty_rate: u64,
    ) -> Result<()> {
        ctx.accounts.update_staking_pool_penalty_rate(new_penalty_rate)
    }

    /// Update staking pool APY
    /// This is the APY for the staking pool.
    /// Parameters:
    /// - 'min_days': The minimum number of days for the APY to be updated.
    /// - 'new_apy': The new APY to be updated.
    /// - 'max_days': The maximum number of days for the APY to be updated.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn update_staking_pool_apy(
        ctx: Context<UpdateStakingPoolAPY>,
        min_days: u32,
        new_apy: u32,
        max_days: Option<u32>,
    ) -> Result<()> {
        ctx.accounts.update_staking_pool_apy(min_days, new_apy, max_days)
    }

    /// Add staking pool APY
    /// This is the APY for the staking pool.
    /// Parameters:
    /// - 'min_days': The minimum number of days for the APY to be added.
    /// - 'max_days': The maximum number of days for the APY to be added.
    /// - 'new_apy': The new APY to be added.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn add_staking_pool_apy(
        ctx: Context<AddStakingPoolAPY>,
        min_days: u32,
        max_days: Option<u32>,
        new_apy: u32,
    ) -> Result<()> {
        ctx.accounts.add_staking_pool_apy(min_days, max_days, new_apy)
    }

    /// Remove staking pool APY
    /// This is the APY for the staking pool.
    /// Parameters:
    /// - 'min_days': The minimum number of days for the APY to be removed.
    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn remove_staking_pool_apy(
        ctx: Context<RemoveStakingPoolAPY>,
        min_days: u32,
    ) -> Result<()> {
        ctx.accounts.remove_staking_pool_apy(min_days)
    }

    #[access_control(is_admin(&ctx.accounts.global_config, &ctx.accounts.authority))]
    pub fn close_program(ctx: Context<CloseProgram>) -> Result<()> {
        ctx.accounts.close_program()
    }

    /// Migrate Stake
    /// Parameters:
    /// - 'existing_stake_amount': The amount of tokens to migrate.
    /// - 'period_days': The lock period for the staking pool.
    /// - 'start_time': The start time of the existing stake.
    /// - 'last_claim_time': The last claim time of the existing stake on the legacy program.
    #[access_control(is_not_paused(&ctx.accounts.global_config))]
    pub fn migrate_stake_legacy_program(
        ctx: Context<MigrateStakePosition>,
        existing_stake_amount: u64,
        period_days: u32,
        start_time: i64,
        last_claim_time: i64,
    ) -> Result<()> {
        migrate::handler(ctx, existing_stake_amount, period_days, start_time, last_claim_time)
    }

    //////////////////////////////// INTERFACE ////////////////////////////////

    /// Stake tokens
    /// Parameters:
    /// - 'amount': The amount of tokens to stake.
    /// - 'period_days': The lock period for the staking pool.
    #[access_control(is_not_paused(&ctx.accounts.global_config))]
    pub fn stake(ctx: Context<Stake>, amount: u64, period_days: u32) -> Result<()> {
        stake::handler(ctx, amount, period_days)
    }

    /// Claim tokens
    /// Parameters:
    /// - 'nonce': The nonce of the stake deposit receipt.
    /// - 'action': The action to take.
    #[access_control(is_not_paused(&ctx.accounts.global_config))]
    pub fn claim(ctx: Context<Claim>, nonce: u64, action: ClaimAction) -> Result<()> {
        claim::handler(ctx, nonce, action)
    }

    /// Unstake tokens
    /// Parameters:
    /// - 'nonce': The nonce of the stake deposit receipt.
    #[access_control(is_not_paused(&ctx.accounts.global_config))]
    pub fn unstake(ctx: Context<Unstake>, nonce: u64) -> Result<()> {
        unstake::handler(ctx, nonce)
    }
}
