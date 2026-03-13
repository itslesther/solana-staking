use anchor_lang::prelude::*;

use crate::{errors::*, state::*};

/// access control modifier
/// Checks if the authority is the admin
/// Params:
///     - global_config: &Account<GlobalConfig>
///     - authority: &AccountInfo
/// Returns an error if the authority is not the admin
pub fn is_admin(global_config: &Account<GlobalConfig>, authority: &AccountInfo) -> Result<()> {
    require!(global_config.authority.eq(&authority.key()), TarsStakingError::Unauthorized);
    Ok(())
}

/// Checks if the staking pool is not paused
/// Params:
///     - global_config: &Account<GlobalConfig>
/// Returns an error if the staking pool is paused
pub fn is_not_paused(global_config: &Account<GlobalConfig>) -> Result<()> {
    require!(!global_config.paused_state, TarsStakingError::StakingPoolPaused);
    Ok(())
}
