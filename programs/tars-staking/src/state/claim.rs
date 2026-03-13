use anchor_lang::prelude::*;

/// Claim action.
/// This is the action that is taken when a user claims rewards.
#[derive(AnchorDeserialize, AnchorSerialize, Clone)]
pub enum ClaimAction {
    /// Claim only  
    ClaimOnly,
    /// Claim and end
    ClaimAndEnd,
    /// Claim and partial unstake
    ClaimAndPartialUnStake(u64),
    /// Claim Partial
    ClaimPartial(u64),
}

/// Claim scenario.
/// This is the scenario that is taken when a user claims rewards.
/// Option1: You claim for the first time before locking period ends
/// Option2: You claim for the first time after locking period ends
/// Option3: You re-claim before locking period ends
/// Option4: You re-claim after locking period ends
#[derive(AnchorDeserialize, AnchorSerialize, Clone)]
pub enum ClaimScenario {
    /// Initial claim before locking period ends
    InitialClaimBeforeLockingPeriod,
    /// Initial claim after locking period ends
    InitialClaimAfterLockingPeriod,
    /// Claim before locking period ends
    ClaimBeforeLockingPeriod,
    /// Claim after locking period ends
    ClaimAfterLockingPeriod,
}
