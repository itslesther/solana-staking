use anchor_lang::prelude::*;

use crate::{constants::SECONDS_IN_A_DAY, state::*};

use super::{get_penalty_amount, get_penalty_rate};

/// Gets the current time
/// Returns the current time in seconds
pub fn get_time() -> Result<i64> {
    let clock = Clock::get()?;

    let unix_timestamp = clock.unix_timestamp;

    Ok(unix_timestamp)
}

/// Gets the end time of the deposit
/// Params:
///     - start_time: i64
///     - lock_period: u32
/// Returns the end time of the deposit
pub fn get_deposit_end_time(start_time: i64, lock_period: u32) -> Result<i64> {
    let end_time = start_time + (lock_period as i64 * SECONDS_IN_A_DAY as i64);

    Ok(end_time)
}

/// Gets the time passed since the last claim
/// Params:
///     - end_time: i64 : The end time to compare
///     - start_time: i64 : The start time to compare
/// Returns the time passed since the last claim. It will return 0 if the time passed is less than 1 day
pub fn get_time_passed(end_time: i64, start_time: i64) -> Result<i64> {
    let time_passed = (end_time - start_time) / SECONDS_IN_A_DAY as i64;

    if time_passed <= 0 {
        return Ok(0);
    }

    Ok(time_passed)
}

/// Converts the lockin period to days
/// Params:
///     - stake_deposit_receipt: &Account<StakeDepositReceipt>
///     - global_config: &Account<GlobalConfig>
/// Returns the lockin period in days
///
pub fn locking_period_to_days_passed(
    stake_deposit_receipt: &Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<i64> {
    let end_time = stake_deposit_receipt.end_time;
    let start_time = stake_deposit_receipt.start_time;

    if global_config.is_program_ended {
        let time_passed = get_time_passed(global_config.program_end_timestamp, start_time)?;
        return Ok(time_passed);
    }

    let time_passed = get_time_passed(end_time, start_time)?;

    Ok(time_passed)
}

/// Gets the unstake penalty amount
/// Params:
///     - stake_deposit_receipt: &Account<StakeDepositReceipt>
///     - global_config: &Account<GlobalConfig>
///     - stake_amount: Option<u64>
/// Returns the unstake penalty amount
pub fn get_unstake_penalty_amount(
    stake_deposit_receipt: &Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
    stake_amount: Option<u64>,
) -> Result<u64> {
    if global_config.is_program_ended {
        return Ok(0);
    }

    // Check if stake deposit receipt has ended or not
    let is_stake_deposit_receipt_ended = stake_deposit_receipt.end_time < get_time()?;
    let mut unstake_amount = 0;

    // If the stake deposit receipt is not ended, then the user will have to pay penalty rate
    if !is_stake_deposit_receipt_ended {
        let penalty_rate = get_penalty_rate(stake_deposit_receipt.end_time, global_config)?;
        let amount = if let Some(amount) = stake_amount {
            amount
        } else {
            stake_deposit_receipt.amount
        };
        unstake_amount = get_penalty_amount(amount, penalty_rate)?;
    }

    Ok(unstake_amount)
}

/// Get claim time
/// Params:
///    - stake_deposit_receipt: &Account<StakeDepositReceipt>
///    - global_config: &Account<GlobalConfig>
pub fn get_claim_time(
    stake_deposit_receipt: &Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<i64> {
    let current_time = get_time()?;

    let end_time = if global_config.is_program_ended {
        global_config.program_end_timestamp.min(current_time).min(stake_deposit_receipt.end_time)
    } else {
        current_time.min(stake_deposit_receipt.end_time)
    };

    Ok(end_time)
}

/// Gets the deposit reward days passed
/// Params:
///     - stake_deposit_receipt: &Account<StakeDepositReceipt>
///     - global_config: &Account<GlobalConfig>
/// Returns the deposit reward days passed
pub fn get_deposit_reward_days_passed(
    stake_deposit_receipt: &Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<i64> {
    let claim_time = get_claim_time(stake_deposit_receipt, global_config)?;

    let start_time = if stake_deposit_receipt.last_claim_time != 0 {
        stake_deposit_receipt.last_claim_time
    } else {
        stake_deposit_receipt.start_time
    };

    get_time_passed(claim_time, start_time)
}

/// Gets the base apy days passed
/// Params:
///     - stake_deposit_receipt: &mut Account<StakeDepositReceipt>
///     - global_config: &Account<GlobalConfig>
/// Returns the base apy days passed
pub fn get_base_apy_days_passed(
    stake_deposit_receipt: &mut Account<StakeDepositReceipt>,
    global_config: &Account<GlobalConfig>,
) -> Result<i64> {
    let current_time = get_time()?;

    let claim_time = if global_config.is_program_ended {
        global_config.program_end_timestamp.min(current_time)
    } else {
        current_time
    };

    if claim_time < stake_deposit_receipt.end_time {
        return Ok(0);
    }

    let start_time = if stake_deposit_receipt.last_base_apy_claim_time != 0 {
        stake_deposit_receipt.last_base_apy_claim_time
    } else {
        stake_deposit_receipt.end_time
    };

    let base_apy_days_passed = get_time_passed(claim_time, start_time)?;

    if global_config.is_program_ended {
        stake_deposit_receipt.active = false;
    }

    stake_deposit_receipt.last_base_apy_claim_time = claim_time;

    Ok(base_apy_days_passed)
}
