use anchor_lang::prelude::*;

use crate::state::reward_pool::RewardPool;

#[account]
#[derive(Default, InitSpace)]
pub struct StakingPool {
    // Staking pool owner
    pub authority: Pubkey,
    // Pool token
    pub pool_token: Pubkey,
    // Pool weight
    pub total_staked: u64,
    // Vault where user tokens will be stored
    pub vault: Pubkey,
    // Reward pool to distribute rewards
    pub reward_pool: RewardPool,
}

impl StakingPool {
    /// Update reward pool
    /// Parameters:
    ///     - amount: amount to increase the rewards claimed
    pub fn update_reward_pool(&mut self, amount: u64) -> Result<()> {
        self.reward_pool.last_amount = amount;
        self.reward_pool.last_claim_time = Clock::get()?.unix_timestamp;
        self.reward_pool.total_rewards_claimed += amount;

        Ok(())
    }
}
