use anchor_lang::prelude::*;

/// Reward pool for a staking pool.
/// This is the structure that is created when a staking pool is created.
/// It contains the configuration for the reward pool.
#[derive(Default, AnchorDeserialize, AnchorSerialize, Clone, InitSpace)]
pub struct RewardPool {
    /// Reward vault
    pub reward_vault: Pubkey,

    /// Last amount
    pub last_amount: u64,

    /// Last claim time
    pub last_claim_time: i64,

    /// Total rewards claimed
    pub total_rewards_claimed: u64,
}

impl RewardPool {
    pub fn new(reward_vault: Pubkey) -> Self {
        Self {
            reward_vault,
            ..Default::default()
        }
    }
}
