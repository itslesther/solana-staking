#!/bin/bash

set -e 

### Description: Modify constants.rs file to add runtime accounts

usage() { echo "Usage: $0 [-g <GLOBAL_CONFIG_ADDRESS>] [-s <STAKING_POOL_ADDRESS>] [-t <TARS_TOKEN_ADDRESS>]" 1>&2; exit 1; }

while getopts ":g:s:t:" opt; do
    case $opt in
        g) GLOBAL_CONFIG_ADDRESS="$OPTARG" ;;
        s) STAKING_POOL_ADDRESS="$OPTARG" ;;
        t) TARS_TOKEN_ADDRESS="$OPTARG" ;;
        \?) echo "Invalid option: -$OPTARG" >&2; usage ;;
        :) echo "Option -$OPTARG requires an argument." >&2; usage ;;
    esac
done

# Check if all required options are set
if [ -z "$GLOBAL_CONFIG_ADDRESS" ] || [ -z "$STAKING_POOL_ADDRESS" ] || [ -z "$TARS_TOKEN_ADDRESS" ] ; then
    echo "Error: Option GLOBAL_CONFIG_ADDRESS, STAKING_POOL_ADDRESS and TARS_TOKEN_ADDRESS are required"
    usage
fi

# Modify constants.rs file to add runtime accounts
sed -i '' "s/pub const GLOBAL_CONFIG_ADDRESS: Pubkey = pubkey!(\"BUfQsK7rxhsjvuWCpLn81zWTiuUTqxMcYe8cUKMmZf5p\");/pub const GLOBAL_CONFIG_ADDRESS: Pubkey = pubkey!(\"$GLOBAL_CONFIG_ADDRESS\");/" programs/tars-staking/src/constants.rs
sed -i '' "s/pub const STAKING_POOL_ADDRESS: Pubkey = pubkey!(\"CnA4KTHgGzc26ESFBZSVcSTwKriZ5yDDk1wN1ovxAyhz\");/pub const STAKING_POOL_ADDRESS: Pubkey = pubkey!(\"$STAKING_POOL_ADDRESS\");/" programs/tars-staking/src/constants.rs
sed -i '' "s/pub const TARS_TOKEN: Pubkey = pubkey!(\"8oAgZ35MwoRga1LqCfBd7UqwP7MHD5RZbSicVXNnnTXD\");/pub const TARS_TOKEN: Pubkey = pubkey!(\"$TARS_TOKEN_ADDRESS\");/" programs/tars-staking/src/constants.rs

