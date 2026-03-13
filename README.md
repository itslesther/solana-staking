# Tars Staking

Staking protocol which allows users to stake tokens and earn rewards and vote for DAO proposals.

### Requirements

- Node.js >= v20
- Yarn v4.5.3
- Rust >= v1.80.1
- Anchor v0.30.1
- Solana CLI v2.0.17

## Setup

- Install dependencies

```bash
yarn install
```

- Copy `.env.example` to `.env` and fill in the values

```bash
cp .env.example .env
```

### Commands

- **Build**

```bash
yarn build
```

- **Tests**

* Anchor normal tests:
  - To run tests we need to have a localnet running

```bash
anchor localnet
```

Example

```bash
anchor run test-admin-ops
```

Between tests we need to reset the localnet

```bash
anchor localnet reset
```

Or just kill the process and start a new one.

- Anchor bankrun tests:
  - For this type of tests we do not need an external node running

```bash
anchor run all-bankrun
```

Or to run one individually:

```bash
anchor run test-stake
```

### Keys

- Generate a new account

```bash
solana-keygen new --outfile /root/solana/my_wallet.json
```

- Retrieve public key

```bash
solana-keygen pubkey <name of the file>
```

example:

```bash
solana-keygen pubkey ~/solana/my_wallet.json
```

- Set a wallet as default for commands

```bash
solana config set --keypair /root/solana/my_wallet.json
```

### Deploy steps:

0. Because the program needs run-time addresses, please update the constants.rs file with the correct addresses. Otherwise, it will result in an error.

```rust
/// Global config address
pub const GLOBAL_CONFIG_ADDRESS: Pubkey = pubkey!("BUfQsK7rxhsjvuWCpLn81zWTiuUTqxMcYe8cUKMmZf5p");
pub const GLOBAL_CONFIG_BUMP: u8 = 254;

/// Tars token
pub const TARS_TOKEN: Pubkey = pubkey!("8oAgZ35MwoRga1LqCfBd7UqwP7MHD5RZbSicVXNnnTXD");

/// Staking pool address
pub const STAKING_POOL_ADDRESS: Pubkey = pubkey!("CnA4KTHgGzc26ESFBZSVcSTwKriZ5yDDk1wN1ovxAyhz");
pub const STAKING_POOL_BUMP: u8 = 255;

pub const STAKING_POOL_VAULT_ADDRESS: Pubkey =
    pubkey!("21yENdvsbUwPXLxqiMSUEnnupeBDzsysit2YDb17Ph94");

pub const LEGACY_TARS_MIGRATOR_PDA: Pubkey =
    pubkey!("86nHLn1LsqR1QdzvktoTiXQkVhpVhxrBQ8o4i8j5JWZ1");
```

For global_config, staking_pool and staking_pool_vault, they are pdas that can be defined beforhand if deriving the accounts with the program id and the correct token address. Thus, you can run the following command with the program id to get the pdas:

```bash
npx ts-node scripts/utils/getPdas.ts <WALLET_NAME>
```

Expected output:

```bash
Getting PDAs...
Program ID: 9Kq61qpi5aysTG42ECKSkVUBW6cyY8FXHi18kNqSmTCo
GLOBAL CONFIG PDA: 5oxe2KTpvTikvz1qF6q7AoMPFwXgovaticoNsknv3BFx
STAKING POOL PDA: CnXCg84DhCctgCRH8pHu2zPxTwWZBMCusNSkF7yKBEjy
STAKING POOL ATA: PSFPi5qowPUA9ipFz7DSbrfqfDCCcKXL6tcyKJuvzvd
```

Then replace the pdas in the constants.rs file with the ones in the output.

1. Deploy the program

```bash
anchor deploy --provider.cluster devnet --provider.wallet <path to wallet.json>
```

2. Create the global config

```bash
npx ts-node scripts/admin/globalConfig/createGlobalConfig.ts <walletName>
```

3. Create the staking pool

```bash
npx ts-node scripts/admin/stakingPool/createStakingPool.ts <walletName>
```

---

### Devnet accounts

- Tars token:
  - [HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6](https://solscan.io/token/HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6?cluster=devnet)
- Tars staking:
  - [Egwvr1tsdPyV2rsNLM1ZTrwMeKS8bpM67jXTxd8QsGGr](https://solscan.io/account/Egwvr1tsdPyV2rsNLM1ZTrwMeKS8bpM67jXTxd8QsGGr?cluster=devnet)
