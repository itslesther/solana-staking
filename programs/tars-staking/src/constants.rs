use anchor_lang::prelude::*;

/// Discriminator length for all accounts
pub const DISCRIMINATOR_LENGTH: usize = 8;

/// Tag for the global config account
pub const GLOBAL_CONFIG_TAG: &str = "global-config";
/// Tag for the stake pool account
pub const STAKE_POOL_TAG: &str = "stake-pool";
/// Tag for the staker account
pub const STAKER_TAG: &str = "staker";
/// Tag for the stake deposit receipt account
pub const STAKE_DEPOSIT_RECEIPT_TAG: &str = "stake-deposit-receipt";

/// Number of seconds in a day
pub const SECONDS_IN_A_DAY: u64 = 86400;
/// Number of seconds in 3 months
pub const SECONDS_IN_THREE_MONTHS: i64 = 3 * 30 * 24 * 60 * 60;
pub const MORE_THAN_SECONDS_IN_THREE_MONTHS: i64 = SECONDS_IN_THREE_MONTHS + 1;
/// Number of seconds in 1 year
pub const SECONDS_IN_ONE_YEAR: i64 = 12 * 30 * 24 * 60 * 60;

/// Maximum size of the APY mapping
pub const MAX_APY_MAPPING_SIZE: usize = 20;
/// Maximum penalty rate
pub const MAX_PENALTY_RATE: u8 = 99;

/// Global config address
/// @TODO: Update this to the actual address
pub const GLOBAL_CONFIG_ADDRESS: Pubkey = pubkey!("8XAtwcDf3SWQeKUCvxZzBxZoQVz1okcFfuMLJhStbXiV");
pub const GLOBAL_CONFIG_BUMP: u8 = 253;

/// Tars token
/// @TODO: Update this to the actual TARS token
pub const TARS_TOKEN: Pubkey = pubkey!("A9SyC9hNbdYuZ3ugVsKVudUgZKTDh5D11ZbyDGbhkwGG");
// POSTA -> HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6

/// Staking pool address
/// @TODO: Update this to the actual staking pool
pub const STAKING_POOL_ADDRESS: Pubkey = pubkey!("Df9QBMxQcfpzQewKAFaKnGqbt4HZQAnMAvdPemnbWT3U");
pub const STAKING_POOL_BUMP: u8 = 254;
// POSTA --> 938hfdM3my8vM9PnEJ3icMNUrmcVVujhRacnfA6nSM8Y

/// @TODO: Update this to the actual staking pool vault
pub const STAKING_POOL_VAULT_ADDRESS: Pubkey =
    pubkey!("HdLouSoUXwjjeNo8VRViYARPg5HMQFYYTx5Xc5nCG3tS");

pub const LEGACY_TARS_MIGRATOR_PDA: Pubkey =
    pubkey!("86nHLn1LsqR1QdzvktoTiXQkVhpVhxrBQ8o4i8j5JWZ1");
