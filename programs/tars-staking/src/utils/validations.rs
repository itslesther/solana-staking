use anchor_lang::prelude::*;

use crate::errors::*;

/// Checks if the staking pool apys are valid
/// Params:
///     - one_month_apy: u32
///     - six_months_apy: u32
///     - one_year_apy: u32
///     - base_apy: u32
/// Returns an error if the apys are not valid
pub fn check_staking_pool_apys(
    one_month_apy: u32,
    six_months_apy: u32,
    one_year_apy: u32,
    base_apy: u32,
) -> Result<()> {
    require!(one_month_apy > 0, TarsStakingError::InvalidOneMonthApy);
    require!(six_months_apy > 0, TarsStakingError::InvalidSixMonthsApy);
    require!(one_year_apy > 0, TarsStakingError::InvalidOneYearApy);
    require!(base_apy > 0, TarsStakingError::InvalidBaseApy);
    Ok(())
}

/// Checks if the deposit amount is valid
/// Params:
///     - deposit_amount: u64
///     - min_stake_amount: u64
/// Throws error if the deposit is not valid.
pub fn is_valid_deposit(deposit_amount: u64, min_stake_amount: u64) -> Result<()> {
    if deposit_amount == 0 || deposit_amount < min_stake_amount {
        return Err(error!(TarsStakingError::InvalidMinDepositAmount));
    }
    Ok(())
}

/// Tests
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_check_staking_pool_apys() {
        assert!(check_staking_pool_apys(10, 20, 30, 10).is_ok());
        assert!(check_staking_pool_apys(0, 20, 30, 10).is_err());
        assert!(check_staking_pool_apys(10, 0, 30, 10).is_err());
        assert!(check_staking_pool_apys(10, 20, 0, 10).is_err());
        assert!(check_staking_pool_apys(10, 20, 30, 0).is_err());
    }

    #[test]
    fn test_is_valid_deposit() {
        assert!(is_valid_deposit(100, 50).is_ok());
        assert!(is_valid_deposit(0, 50).is_err());
        assert!(is_valid_deposit(40, 50).is_err());
    }
}
