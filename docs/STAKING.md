# Staking Program Development

![Tars Staking](./staking_architecture.png)

## State

- **Global Config**: Global configuration for the staking program.

```rust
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
```

- **Staking Pool**: Staking pool configuration for the staking program.

```rust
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
```

- **Reward Pool**: Reward pool configuration for the staking program.

```rust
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
```

- **Staker**: Staker configuration for the staking program.

```rust
#[account]
#[derive(Default, InitSpace)]
pub struct Staker {
    // Stakker owner.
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
```

- **Stake Deposit Receipt**: Stake deposit receipt configuration for the staking program.

```rust
#[account]
#[derive(Default, InitSpace)]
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
}
```

## Instructions

### Admin operations

- `create_global_config`: Create the global config account.
- `set_global_config_authority`: Set the authority of the global config account.
- `accept_global_config_authority`: Accept the authority of the global config account.
- `update_global_config`: Update the global config account.
- `set_global_config_paused_state`: Set the paused state of the global config account.
- `update_staking_pool_penalty_rate`: Update the penalty rate of the staking pool.
- `update_staking_pool_apy`: Update the penalty rate of the staking pool.
- `add_staking_pool_apy`: Add a new APY period to the staking pool.
- `remove_staking_pool_apy`: Remove an APY from the staking pool.
- `create_staking_pool`: Create the staking pool account.
- `close_program`: Close the program.

### User operations

- `stake`: Stake tokens.
- `claim`: Claim tokens.
- `unstake`: Unstake tokens.

---

### Behavior

#### Program initialization

1. Create global config: Set up of the program. Parameters:

   - `authority`: The authority of the program.
   - `stake_token`: The stake token.
   - `min_stake_amount`: The minimum stake amount.
   - `max_stake_amount`: The maximum stake amount.
   - `one_month_apy`: The APY for 1 month.
   - `six_months_apy`: The APY for 6 months.
   - `one_year_apy`: The APY for 1 year.
   - `base_apy`: The base APY.
   - `penalty_rate`: The penalty rate.

2. Create staking pool: Set up of the staking pool. Parameters:
   - `authority`: The authority of the staking pool.
   - `pool_token`: The pool token.
   - `total_staked`: The total staked amount.
   - `vault`: The vault where user tokens will be stored.
   - `reward_pool`: The reward pool structure. Relationship with vault ata.

#### Apy mapping

- To have a dynamic structure for handling different periods with their respective apys, we have decided to use a mapping of `u16` to `u16` vectors.

- The access to this structure is by simply using the period in days as index of the periods vector.

- This way, if a user wants to stake for one month, he will call to the program:

```typescript
program.methods.stake(amount,30).accounts()....
```

- If the apy is not set for the period, the program will throw an error.

#### Program operations

- 'Stake': As described above, the user will be able to transfer tars tokens to the staking pool. In order to do that, he/she will need to have a staker account created. Also, once the user has staked, the program will create a stake deposit receipt for the user. This will be used later for claim and unstake operations.

#### Claim options

- When a user wants to claim rewards, he/she will need to decide between three possible options:

1. Claim and End: Claim all rewards and end the staking period. This will unstake the user's tokens.
2. Claim: Claim only rewards. This will not modify the user stake, and thus, once time has passed, the user will be able to claim again.
3. Claim and Unstake partially: Claim all rewards and unstake partially the user's tokens. This will modify the user stake, and thus, once time has passed, the user will be able to claim rewards in proportion of the new stake that was left in the staking pool.

#### Unstake

- A user will not be able to unstake without any penalty rate if
  - Stake desposit receipt is no longer active.
  - User has not claimed rewards.

* **Penalty rate behavior**:

- If a user unstakes before the end of the staking period, he will be penalized by a percentage of the rewards. This percentage is set by the program authority and is stored in the global config account. It does not appliy for rewards though. You are allowed to call the claim and Only functions if you do not want to play with the ball.
- The penalty is applied to the stake deposit receipt.
- The collected penalty will be added to the reward pool.

---

### Migration from V1

- A user that wants to migrate from tars staking v1 to v2 will need to call the function **migrate_existing_stake_position** from the V1 legacy contract.

This function will automatically migrate user stakes from legacy contract into the new contract.
