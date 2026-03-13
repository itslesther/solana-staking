use anchor_lang::prelude::*;

use super::APYMapping;

/// Global config for the staking program.
/// This is the first account that is created when the program is initialized.
/// It contains the configuration for all the staking pools.

#[account]
#[derive(Default, InitSpace)]
pub struct GlobalConfig {
    /// Stake master owner
    pub authority: Pubkey,

    /// Pending authority
    pub pending_authority: Option<Pubkey>,

    /// Minimum stake amount
    pub min_stake_amount: u64,

    ///  PAUSED STATE.
    pub paused_state: bool,

    /// APY mapping
    pub apy_mapping: APYMapping,

    /// Base APY
    pub base_apy: u32,

    /// Penalty rate
    pub penalty_rate: u64,

    /// Staking program end
    pub is_program_ended: bool,

    /// Staking program end timestamp
    pub program_end_timestamp: i64,
}
