use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::Mint;
use anchor_spl::token::Token;
use anchor_spl::token::TokenAccount;

use crate::constants::*;
use crate::errors::TarsStakingError;
use crate::state::*;

/// Create staking pool instruction
#[derive(Accounts)]
pub struct CreateStakingPool<'info> {
    //Payer account (owner of the program)
    #[account(mut)]
    pub authority: Signer<'info>,

    //The [StakingPool] to be created.
    #[account(
        init,
        address = STAKING_POOL_ADDRESS,
        seeds = [STAKE_POOL_TAG.as_bytes(), TARS_TOKEN.key().as_ref()],
        bump,
        payer = authority,
        space = DISCRIMINATOR_LENGTH + StakingPool::INIT_SPACE
    )]
    pub staking_pool: Account<'info, StakingPool>,

    /// SPL Token Mint of the underlying token to be deposited for staking
    pub mint: Account<'info, Mint>,

    #[account(
            init_if_needed,
            payer = authority,
            associated_token::mint = mint,
            associated_token::authority = global_config,
        )]
    pub staking_pool_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = staking_pool
    )]
    pub reward_pool_ata: Box<Account<'info, TokenAccount>>,

    #[account(mut,
        address = GLOBAL_CONFIG_ADDRESS
    )]
    pub global_config: Box<Account<'info, GlobalConfig>>,

    pub system_program: Program<'info, System>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
}

/// Create staking pool handler
pub fn handler(ctx: Context<CreateStakingPool>) -> Result<()> {
    let staking_pool = &mut ctx.accounts.staking_pool;

    staking_pool.authority = ctx.accounts.authority.key();

    staking_pool.pool_token = TARS_TOKEN.key();
    staking_pool.vault = ctx.accounts.staking_pool_ata.key();

    if ctx.accounts.mint.key() != TARS_TOKEN.key() {
        return Err(TarsStakingError::InvalidStakeToken.into());
    }

    ctx.accounts.staking_pool.reward_pool = RewardPool::new(ctx.accounts.reward_pool_ata.key());

    emit!(LogCreateStakingPoolEvent {
        staking_pool: ctx.accounts.staking_pool.key(),
        stake_token: ctx.accounts.mint.key(),
        vault: ctx.accounts.staking_pool_ata.key(),
        reward_vault: ctx.accounts.reward_pool_ata.key(),
    });

    Ok(())
}

/// Event emitted when a staking pool is created
/// Emit Staking pool account  
/// Parameters
///     - staking_pool: staking pool account
///     - stake_token: tars token
///     - vault: vault pda
///     - reward_vault: reward vault pda
#[event]
pub struct LogCreateStakingPoolEvent {
    #[index]
    pub staking_pool: Pubkey,

    pub stake_token: Pubkey,
    pub vault: Pubkey,
    pub reward_vault: Pubkey,
}
