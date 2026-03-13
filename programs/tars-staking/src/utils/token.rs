use anchor_lang::prelude::*;
use anchor_spl::token::{self, TokenAccount, Transfer};

use crate::errors::*;

/// Checks if the token balance is enough
/// Params:
///     - token_acc: &Account<TokenAccount>
///     - amount: u64
/// Throws an error if the token balance is not enough  
pub fn check_token_balance(token_acc: &Account<TokenAccount>, amount: u64) -> Result<()> {
    let token_balance = token_acc.amount;

    require!(token_balance >= amount, TarsStakingError::InsufficientRewardsPoolBalance);

    Ok(())
}

/// Utility function for transferring SPL tokens
/// Params:
///     - amount: u64
///     - from: Account<'info, TokenAccount>
///     - to: Account<'info, TokenAccount>
///     - authority: AccountInfo<'info>
///     - token_program: AccountInfo<'info>
pub fn transfer_tokens<'info>(
    amount: u64,
    from: AccountInfo<'info>,
    to: AccountInfo<'info>,
    authority: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    signer: Option<&[&[&[u8]]]>,
) -> Result<()> {
    let cpi_accounts = Transfer {
        from: from.to_account_info(),
        to: to.to_account_info(),
        authority,
    };

    let cpi_ctx = if let Some(signer) = signer {
        CpiContext::new_with_signer(token_program, cpi_accounts, signer)
    } else {
        CpiContext::new(token_program, cpi_accounts)
    };

    token::transfer(cpi_ctx, amount)?;

    Ok(())
}
