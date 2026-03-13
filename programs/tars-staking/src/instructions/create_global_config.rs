use crate::constants::*;
use crate::state::*;

use crate::{errors::TarsStakingError, utils::check_staking_pool_apys};
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct CreateGlobalConfig<'info> {
    //Payer account (owner of the program)
    #[account(signer, mut)]
    pub authority: Signer<'info>,

    //The [GlobalConfig] to be created.
    #[account(
        init,
        address = GLOBAL_CONFIG_ADDRESS,
        seeds = [
            GLOBAL_CONFIG_TAG.as_bytes(),
        ],
        bump,
        payer = authority,
        space = DISCRIMINATOR_LENGTH + GlobalConfig::INIT_SPACE,
    )]
    pub global_config: Account<'info, GlobalConfig>,
    pub system_program: Program<'info, System>,
}

/// Create global config handler
/// Parameters:
/// - 'min_stake_amount': The minimum amount of tokens that can be staked.
/// - 'one_month_apy': The APY for 1 month.
/// - 'six_months_apy': The APY for 6 months.
/// - 'one_year_apy': The APY for 1 year.
/// - 'penalty_rate': The penalty rate for the staking pool.
pub fn handler(
    ctx: Context<CreateGlobalConfig>,
    min_stake_amount: u64,
    one_month_apy: u32,
    six_months_apy: u32,
    one_year_apy: u32,
    base_apy: u32,
    penalty_rate: u64,
) -> Result<()> {
    let global_config = &mut ctx.accounts.global_config;

    if min_stake_amount == 0 {
        return Err(TarsStakingError::InvalidMinStakeAmount.into());
    }

    if penalty_rate > MAX_PENALTY_RATE as u64 {
        return Err(TarsStakingError::InvalidPenaltyRate.into());
    }

    global_config.min_stake_amount = min_stake_amount;

    check_staking_pool_apys(one_month_apy, six_months_apy, one_year_apy, base_apy)?;

    // Initialize APY mapping with default periods
    let mut apy_mapping = APYMapping::default();

    // Add default periods (30 days, 180 days, 365 days)
    apy_mapping.add_period_apy(APYPeriod {
        min_days: 30,
        max_days: Some(179),
        apy_bps: one_month_apy,
    });
    apy_mapping.add_period_apy(APYPeriod {
        min_days: 180,
        max_days: Some(364),
        apy_bps: six_months_apy,
    });
    apy_mapping.add_period_apy(APYPeriod {
        min_days: 365,
        max_days: None,
        apy_bps: one_year_apy,
    });

    global_config.base_apy = base_apy;

    global_config.authority = ctx.accounts.authority.key();

    global_config.paused_state = false;

    global_config.apy_mapping = apy_mapping;

    global_config.penalty_rate = penalty_rate;

    global_config.is_program_ended = false;

    emit!(LogCreateGlobalConfigEvent {
        stake_token: TARS_TOKEN.key(),
        min_stake_amount,
        one_month_apy,
        six_months_apy,
        one_year_apy,
        base_apy,
        penalty_rate,
    });

    Ok(())
}

/// Log created global config event
/// Parameters:
///     - stake_token: stake tars token
///     - min_stake_amount: min stake deposit amount
///     - one_month_apy: one month apy
///     - six_month_apy: six month apy
///     - one_year_apy: one year apy
///     - base_apy: base apy
///     - penalty_rate: penalty rate
#[event]
pub struct LogCreateGlobalConfigEvent {
    #[index]
    pub stake_token: Pubkey,

    pub min_stake_amount: u64,
    pub one_month_apy: u32,
    pub six_months_apy: u32,
    pub one_year_apy: u32,
    pub base_apy: u32,
    pub penalty_rate: u64,
}
