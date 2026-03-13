use anchor_lang::prelude::*;

use crate::{constants::*, errors::*, state::*, utils::get_time};

//////////////////////////////// INSTRUCTIONS ////////////////////////////////

/// Admin instructions
///
/// These instructions are only available to the admin of the [Global Config]
/// and are used to update the [Global Config] and [Staking Pool]
/// Set global config authority
/// Sets new authoritty
#[derive(Accounts)]
pub struct SetGlobalConfigAuthority<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(
      mut,
      address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Accepts global config authority
#[derive(Accounts)]
pub struct AcceptGlobalConfigAuthority<'info> {
    #[account(mut, signer)]
    pub new_authority: Signer<'info>,

    #[account(
        mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Change global config paused state
#[derive(Accounts)]
pub struct ChangeGlobalConfigPausedState<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Update global config
#[derive(Accounts)]
pub struct UpdateGlobalConfig<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Update staking pool penalty rate
#[derive(Accounts)]
#[instruction(new_penalty_rate: u64)]
pub struct UpdateStakingPoolPenaltyRate<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Update staking pool APY
#[derive(Accounts)]
pub struct UpdateStakingPoolAPY<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Add staking pool APY
#[derive(Accounts)]
pub struct AddStakingPoolAPY<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Remove staking pool APY
#[derive(Accounts)]
pub struct RemoveStakingPoolAPY<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

/// Close program
#[derive(Accounts)]
pub struct CloseProgram<'info> {
    #[account(mut, signer)]
    pub authority: Signer<'info>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS,
    )]
    pub global_config: Account<'info, GlobalConfig>,
}

//////////////////////////////// HANDLERS ////////////////////////////////

/// Set the authority of the [Global Config]
/// - Params:
///     - new_authority: The new authority of the [Global Config]
impl<'info> SetGlobalConfigAuthority<'info> {
    pub fn set_global_config_authority(&mut self, new_authority: Pubkey) -> Result<()> {
        let global_config = &mut self.global_config;
        let old_auth = global_config.authority;

        global_config.pending_authority = Some(new_authority);

        emit!(LogUpdateGlobalConfigAuthEvent {
            new_pending_auth: global_config.pending_authority.unwrap(),
            old_auth,
        });

        Ok(())
    }
}

/// Change the paused state of the [Global Config]
/// - Params:
///     - new_paused_state: The new paused state of the [Global Config]
impl<'info> ChangeGlobalConfigPausedState<'info> {
    pub fn set_global_config_paused_state(&mut self) -> Result<()> {
        let global_config = &mut self.global_config;
        global_config.paused_state = !global_config.paused_state;

        emit!(LogChangeGlobalConfigPausedStateEvent {
            paused: global_config.paused_state,
        });

        Ok(())
    }
}

/// Update the [Global Config]
/// - Params:
///     - min_stake_amount: The minimum stake amount of the [Global Config]
///     - one_month_apy: The one month APY of the [Global Config]
///     - six_months_apy: The six months APY of the [Global Config]
///     - one_year_apy: The one year APY of the [Global Config]
///     - base_apy: The base APY of the [Global Config]
///     - penalty_rate: The penalty rate of the [Global Config]
impl<'info> UpdateGlobalConfig<'info> {
    pub fn update_global_config(
        &mut self,
        min_stake_amount: u64,
        one_month_apy: u32,
        six_months_apy: u32,
        one_year_apy: u32,
        base_apy: u32,
        penalty_rate: u64,
    ) -> Result<()> {
        let global_config = &mut self.global_config;

        if min_stake_amount == 0 {
            return Err(TarsStakingError::InvalidMinStakeAmount.into());
        }

        if penalty_rate > MAX_PENALTY_RATE as u64 {
            return Err(TarsStakingError::InvalidPenaltyRate.into());
        }

        global_config.min_stake_amount = min_stake_amount;
        global_config.penalty_rate = penalty_rate;
        global_config.base_apy = base_apy;

        global_config.apy_mapping.update_period_apy(
            30,
            APYPeriod {
                min_days: 30,
                max_days: Some(179),
                apy_bps: one_month_apy,
            },
        );
        global_config.apy_mapping.update_period_apy(
            180,
            APYPeriod {
                min_days: 180,
                max_days: Some(364),
                apy_bps: six_months_apy,
            },
        );
        global_config.apy_mapping.update_period_apy(
            365,
            APYPeriod {
                min_days: 365,
                max_days: None,
                apy_bps: one_year_apy,
            },
        );

        emit!(LogUpdateGlobalConfigEvent {
            min_stake_amount: global_config.min_stake_amount,
            one_month_apy: global_config.apy_mapping.get_apy_for_days(30).unwrap_or(0),
            six_months_apy: global_config.apy_mapping.get_apy_for_days(180).unwrap_or(0),
            one_year_apy: global_config.apy_mapping.get_apy_for_days(365).unwrap_or(0),
            base_apy: global_config.base_apy,
            penalty_rate: global_config.penalty_rate,
        });

        Ok(())
    }
}

/// Update the penalty rate of the [Staking Pool]
/// - Params:
///     - new_penalty_rate: The new penalty rate of the [Staking Pool]
impl<'info> UpdateStakingPoolPenaltyRate<'info> {
    pub fn update_staking_pool_penalty_rate(&mut self, new_penalty_rate: u64) -> Result<()> {
        let old_penalty_rate = self.global_config.penalty_rate;

        if new_penalty_rate > MAX_PENALTY_RATE as u64 {
            return Err(TarsStakingError::InvalidPenaltyRate.into());
        }

        self.global_config.penalty_rate = new_penalty_rate;

        emit!(LogUpdateStakingPoolPenaltyRateEvent {
            old_penalty_rate,
            new_penalty_rate: self.global_config.penalty_rate,
        });

        Ok(())
    }
}

/// Update the APY of the [Staking Pool]
/// - Params:
///     - min_days: The minimum number of days for the APY to be updated
///     - new_apy: The new APY to be updated
///     - max_days: The maximum number of days for the APY to be updated
impl<'info> UpdateStakingPoolAPY<'info> {
    pub fn update_staking_pool_apy(
        &mut self,
        min_days: u32,
        new_apy: u32,
        max_days: Option<u32>,
    ) -> Result<()> {
        let global_config = &mut self.global_config;

        if global_config.apy_mapping.get_apy_for_days(min_days).is_none() {
            return Err(TarsStakingError::InvalidPeriod.into());
        }

        let old_apy = global_config.apy_mapping.get_apy_for_days(min_days).unwrap();

        let updated = global_config.apy_mapping.update_period_apy(
            min_days,
            APYPeriod {
                min_days,
                max_days,
                apy_bps: new_apy,
            },
        );

        if !updated {
            return Err(TarsStakingError::InvalidPeriod.into());
        }

        emit!(LogUpdateStakingPoolAPYEvent {
            period: min_days,
            old_apy,
            new_apy,
        });

        Ok(())
    }
}

/// Add the APY of the [Staking Pool]
/// - Params:
///     - min_days: The minimum number of days for the APY to be added
///     - max_days: The maximum number of days for the APY to be added
///     - new_apy: The new APY to be added
impl<'info> AddStakingPoolAPY<'info> {
    pub fn add_staking_pool_apy(
        &mut self,
        min_days: u32,
        max_days: Option<u32>,
        new_apy: u32,
    ) -> Result<()> {
        let global_config = &mut self.global_config;

        if global_config.apy_mapping.get_apy_for_days(min_days).is_some() {
            return Err(TarsStakingError::PeriodAlreadyExists.into());
        }

        if global_config.apy_mapping.periods.len() == MAX_APY_MAPPING_SIZE {
            return Err(TarsStakingError::MaxAPYMappingSizeReached.into());
        }

        let added = global_config.apy_mapping.add_period_apy(APYPeriod {
            min_days,
            max_days,
            apy_bps: new_apy,
        });

        if !added {
            return Err(TarsStakingError::InvalidPeriod.into());
        }

        emit!(LogAddStakingPoolAPYEvent {
            min_days,
            max_days,
            new_apy: global_config.apy_mapping.get_apy_for_days(min_days).unwrap(),
        });

        Ok(())
    }
}

/// Remove the APY of the [Staking Pool]
/// - Params:
///     - min_days: The minimum number of days for the APY to be removed
impl<'info> RemoveStakingPoolAPY<'info> {
    pub fn remove_staking_pool_apy(&mut self, min_days: u32) -> Result<()> {
        let global_config = &mut self.global_config;
        let removed = global_config.apy_mapping.remove_period_apy(min_days);

        if !removed {
            return Err(TarsStakingError::InvalidPeriod.into());
        }

        emit!(LogRemoveStakingPoolAPYEvent { min_days });

        Ok(())
    }
}

/// Accept the authority of the [Global Config]
impl<'info> AcceptGlobalConfigAuthority<'info> {
    pub fn accept_global_config_authority(&mut self) -> Result<()> {
        let global_config = &mut self.global_config;

        let signer = &self.new_authority;

        if global_config.pending_authority.is_none()
            || global_config.pending_authority.unwrap() != signer.key()
        {
            return Err(TarsStakingError::Unauthorized.into());
        }

        global_config.pending_authority = None;

        global_config.authority = self.new_authority.key();

        emit!(LogAcceptGlobalConfigAuthorityEvent {
            new_auth: global_config.authority,
        });

        Ok(())
    }
}

/// Close the program
/// - Params:
///     - None
impl<'info> CloseProgram<'info> {
    pub fn close_program(&mut self) -> Result<()> {
        let global_config = &mut self.global_config;

        global_config.is_program_ended = true;
        global_config.program_end_timestamp = get_time()?;

        emit!(LogCloseProgramEvent {
            timestamp: global_config.program_end_timestamp,
        });

        Ok(())
    }
}

//////////////////////////////// EVENTS ////////////////////////////////

/// Log the update of the [Global Config] authority
/// Parameters:
///     - new_auth: The new [Global Config] authority
///     - old_auth: The old authority to be replaced
#[event]
pub struct LogUpdateGlobalConfigAuthEvent {
    // The new [Global Config] authority.
    #[index]
    pub new_pending_auth: Pubkey,

    // Old authority to be replaced.
    pub old_auth: Pubkey,
}

/// Log the change of the [Global Config] paused state
/// Parameters:
///     - paused: The new paused state of the [Global Config]
#[event]
pub struct LogChangeGlobalConfigPausedStateEvent {
    pub paused: bool,
}

/// Log the update of the [Global Config]
/// Parameters:
///     - min_stake_amount: The minimum stake amount of the [Global Config]
///     - one_month_apy: The one month APY of the [Global Config]
///     - six_months_apy: The six months APY of the [Global Config]
///     - one_year_apy: The one year APY of the [Global Config]
///     - base_apy: The base APY of the [Global Config]
///     - penalty_rate: The penalty rate of the [Global Config]
#[event]
pub struct LogUpdateGlobalConfigEvent {
    pub min_stake_amount: u64,
    pub one_month_apy: u32,
    pub six_months_apy: u32,
    pub one_year_apy: u32,
    pub base_apy: u32,
    pub penalty_rate: u64,
}

/// Log the update of the [Staking Pool] penalty rate
/// Parameters:
///     - old_penalty_rate: The old penalty rate of the [Staking Pool]
///     - new_penalty_rate: The new penalty rate of the [Staking Pool]
#[event]
pub struct LogUpdateStakingPoolPenaltyRateEvent {
    pub old_penalty_rate: u64,
    pub new_penalty_rate: u64,
}

/// Log the update of the [Staking Pool] APY
/// Parameters:
///     - period: The period of the [Staking Pool]
///     - old_apy: The old APY of the [Staking Pool]
///     - new_apy: The new APY of the [Staking Pool]
#[event]
pub struct LogUpdateStakingPoolAPYEvent {
    pub period: u32,
    pub old_apy: u32,
    pub new_apy: u32,
}

/// Log the addition of a new APY period to the [Staking Pool]
/// Parameters:
///     - min_days: The minimum number of days for the APY to be added
///     - max_days: The maximum number of days for the APY to be added
///     - new_apy: The new APY to be added
#[event]
pub struct LogAddStakingPoolAPYEvent {
    pub min_days: u32,
    pub max_days: Option<u32>,
    pub new_apy: u32,
}

/// Log the removal of an APY period from the [Staking Pool]
/// Parameters:
///     - min_days: The minimum number of days for the APY to be removed
#[event]
pub struct LogRemoveStakingPoolAPYEvent {
    pub min_days: u32,
}

/// Log the acceptance of the [Global Config] authority
/// Parameters:
///     - new_auth: The new [Global Config] authority
#[event]
pub struct LogAcceptGlobalConfigAuthorityEvent {
    pub new_auth: Pubkey,
}

/// Log the closing of the program
/// Parameters:
///     - timestamp: The timestamp of the closing of the program
#[event]
pub struct LogCloseProgramEvent {
    pub timestamp: i64,
}
