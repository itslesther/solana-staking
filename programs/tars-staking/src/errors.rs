use anchor_lang::error_code;

/// @dev Error codes for the Tars Staking program.
/// @dev The error codes are in the range of 6000 to 6999.
#[error_code]
pub enum TarsStakingError {
    #[msg("You are not authorized to perform this action.")]
    Unauthorized, // 6000

    #[msg("Invalid min stake amount")]
    InvalidMinStakeAmount, // 6001

    #[msg("Invalid one month APY")]
    InvalidOneMonthApy, // 6002

    #[msg("Invalid six months APY")]
    InvalidSixMonthsApy, // 6003

    #[msg("Invalid one year APY")]
    InvalidOneYearApy, // 6004

    #[msg("Invalid min deposit amount")]
    InvalidMinDepositAmount, // 6005

    #[msg("Unauthorized deposit account")]
    UnauthorizedDepositAccount, // 6006

    #[msg("Token acccount does not match stake token mint account")]
    InvalidTokenAccount, // 6007

    #[msg("Unauthorized staker")]
    UnauthorizedStaker, // 6008

    #[msg("Insufficient rewards pool balance")]
    InsufficientRewardsPoolBalance, // 6009

    #[msg("No rewards to claim")]
    NoRewardsToClaim, // 6010

    #[msg("Invalid partial unstake amount")]
    InvalidPartialUnstakeAmount, // 6011

    #[msg("Stake deposit receipt not active")]
    StakeDepositReceiptNotActive, // 6012

    #[msg("Invalid nonce")]
    InvalidNonce, // 6013

    #[msg("Remaining rewards to claim")]
    RemainingRewardsToClaim, // 6014

    #[msg("Staking pool is paused")]
    StakingPoolPaused, // 6015

    #[msg("Invalid penalty rate")]
    InvalidPenaltyRate, // 6016

    #[msg("Invalid stake token")]
    InvalidStakeToken, // 6017

    #[msg("Invalid period")]
    InvalidPeriod, // 6018

    #[msg("Invalid lock period")]
    InvalidLockPeriod, // 6019

    #[msg("Period already exists")]
    PeriodAlreadyExists, // 6020

    #[msg("Max APY mapping size reached")]
    MaxAPYMappingSizeReached, // 6021

    #[msg("Math overflow")]
    MathOverflow, // 6022

    #[msg("Staker is not initialized")]
    StakerNotInitialized, // 6023

    #[msg("Invalid base APY")]
    InvalidBaseApy, // 6024

    #[msg("Program ended")]
    ProgramEnded, // 6025

    #[msg("Invalid rewards to claim")]
    InvalidRewardsToClaim, // 6026
}
