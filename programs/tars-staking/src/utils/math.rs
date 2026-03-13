use anchor_lang::prelude::*;

use super::{get_base_apy_days_passed, get_claim_time, get_deposit_reward_days_passed};
use crate::{errors::*, state::*, utils::get_time};

/// Calculates the claim amount
/// Params:
///     - stake_deposit_receipt: &mut Account<StakeDepositReceipt>
///     - global_config: &Account<GlobalConfig>
/// Returns the claim amount    
pub fn get_claim_amount(
    stake_deposit_receipt: &mut Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<u64> {
    #[allow(unused_assignments)]
    let mut reward: u64 = 0;
    let amount: u64 = stake_deposit_receipt.amount;

    // Determine actual time to use
    let claim_time = get_claim_time(stake_deposit_receipt, global_config)?;

    // Calculate rewards using deposit APY

    // First time claiming
    let deposit_reward_days_passed: i64 =
        get_deposit_reward_days_passed(stake_deposit_receipt, global_config)?;

    let reward_from_stake_deposit =
        _get_claim_reward(amount, stake_deposit_receipt.apy, deposit_reward_days_passed)?;

    // Calculate rewards using base APY
    let base_reward_days_passed: i64 =
        get_base_apy_days_passed(stake_deposit_receipt, global_config)?;

    let reward_from_base_apy =
        _get_claim_reward(amount, global_config.base_apy, base_reward_days_passed)?;

    reward = reward_from_stake_deposit
        .checked_add(reward_from_base_apy)
        .ok_or(error!(TarsStakingError::MathOverflow))?;

    reward = reward
        .checked_add(stake_deposit_receipt.accumulated_rewards)
        .ok_or(error!(TarsStakingError::MathOverflow))?;

    stake_deposit_receipt.update_last_claim_time(claim_time)?;

    Ok(reward)
}

/// Calculates the claim amount
/// Params:
///     - stake_deposit_receipt: &mut Account<StakeDepositReceipt>
/// Returns the claim amount    
pub fn calculate_claim_amount(
    stake_deposit_receipt: &mut Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<u64> {
    let reward = get_claim_amount(stake_deposit_receipt, global_config)?;

    Ok(reward)
}

/// Calculates the claim reward
/// Params:
///     - amount: u64
///     - apy: u32
///     - days_passed: i64
/// Returns the claim reward
pub fn _get_claim_reward(amount: u64, apy: u32, days_passed: i64) -> Result<u64> {
    const DIVISION_FACTOR: u64 = 36500;

    let reward: u64 = (amount * apy as u64 * days_passed as u64)
        .checked_div(DIVISION_FACTOR)
        .ok_or(error!(TarsStakingError::MathOverflow))?;

    Ok(reward)
}

/// Gets the penalty rate
/// Params:
///     - stake_deposit_receipt_end_time: i64
///     - global_config: &Account<GlobalConfig>
/// Returns the penalty rate
pub fn get_penalty_rate(
    stake_deposit_receipt_end_time: i64,
    global_config: &Account<GlobalConfig>,
) -> Result<u64> {
    let now = get_time()?;

    // If program is ended then penalty rate is 0
    if global_config.is_program_ended {
        return Ok(0);
    }

    // Check if penalty rate is met
    let penalty_rate = if now < stake_deposit_receipt_end_time && global_config.penalty_rate != 0 {
        global_config.penalty_rate
    } else {
        0
    };

    Ok(penalty_rate)
}

/// Gets the penalty unstake amount
/// Params:
///     - amount: u64
///     - penalty_rate: u64
/// Returns the penalty unstake amount
pub fn get_penalty_amount(amount: u64, penalty_rate: u64) -> Result<u64> {
    let penalty_amount = (amount * penalty_rate).checked_div(100).unwrap();

    Ok(penalty_amount)
}
