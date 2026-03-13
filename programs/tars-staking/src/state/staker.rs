use anchor_lang::prelude::*;

use crate::get_time;

/// Staker account.
/// This is the account that is created when a user stakes tokens.
/// It contains the configuration for the staker.
#[account]
#[derive(Default, InitSpace)]
pub struct Staker {
    // Staker owner.
    pub authority: Pubkey,
    // Staking pool associated to the staker.
    pub staking_pool: Pubkey,
    // Total rewards claimed
    pub total_claimed_rewards: u64,
    // Total token staked
    pub total_staked: u64,
    // Amount of active deposits
    pub active_deposits: u64,
    // Nonce to manage
    pub nonce: u64,
    // Whether the staker is initialized or not
    pub is_initialized: bool,
}

impl Staker {
    /// Update the staker.
    /// Parameters:
    ///     - claimed_amount: Option<u64>
    ///     - decrease_staked: Option<u64>
    ///     - decrease_active_deposits: Option<bool>
    pub fn update_staker(
        &mut self,
        claimed_amount: Option<u64>,
        decrease_staked: Option<u64>,
        decrease_active_deposits: Option<bool>,
    ) -> Result<()> {
        if let Some(claimed_amount) = claimed_amount {
            self.total_claimed_rewards += claimed_amount;
        }
        if let Some(decrease_staked) = decrease_staked {
            self.total_staked -= decrease_staked;
        }
        if let Some(decrease_active_deposits) = decrease_active_deposits {
            if decrease_active_deposits {
                self.active_deposits -= 1;
            }
        }
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Default)]
pub enum LockPeriod {
    #[default]
    OneMonth,
    SixMonths,
    OneYear,
}

/// Stake deposit receipt.
/// This is the account that is created when a user stakes tokens.
/// It contains the configuration of the deposit.
#[account]
#[derive(Default, InitSpace, Debug)]
pub struct StakeDepositReceipt {
    // Staker account
    pub staker: Pubkey,

    // Stake nonce
    pub stake_nonce: u64,

    // Stake amount
    pub amount: u64,

    // Unstaked amount
    pub unstaked_amount: u64,

    // Stake APY
    pub apy: u32,

    // Start timestamp
    pub start_time: i64,

    // End timestamp
    pub end_time: i64,

    // Locking period
    pub lock_period: u32,

    // Whether it is active or not
    pub active: bool,

    // Last claim time
    pub last_claim_time: i64,

    // Last base apy claim time
    pub last_base_apy_claim_time: i64,

    // Accumulated rewards
    pub accumulated_rewards: u64,
}

impl StakeDepositReceipt {
    /// Update deposit
    /// Parameters:
    ///     - amount: amount unstaked
    ///     - active: whether the deposit remains active
    ///     - update_accumulated_rewards: to set to zero deposit accumulated rewards
    pub fn update_deposit(
        &mut self,
        amount: Option<u64>,
        active: Option<bool>,
        update_accumulated_rewards: Option<bool>,
    ) -> Result<()> {
        if let Some(amount) = amount {
            self.unstaked_amount += amount;
        }

        if matches!(active, Some(false)) {
            self.active = false;
        }

        if matches!(update_accumulated_rewards, Some(true)) {
            self.accumulated_rewards = 0;
        }

        self.last_claim_time = get_time()?;
        Ok(())
    }

    /// Update deposit last claim time
    /// Parameters:
    ///     - time: time to update
    pub fn update_last_claim_time(&mut self, time: i64) -> Result<()> {
        self.last_claim_time = time;

        Ok(())
    }
}
