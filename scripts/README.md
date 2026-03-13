# Scripts

- List of available scripts to interact with the program

### Admin

- Create global config:

```bash
npx ts-node scripts/admin/globalConfig/createGlobalConfig.ts <WALLET_NAME>
```

- Fetch global config data:

```bash
npx ts-node scripts/admin/globalConfig/fetchGlobalConfig.ts <WALLET_NAME> <PROGRAM_ADDRESS>
```

- Update global config:

```bash
npx ts-node scripts/admin/globalConfig/updateGlobalConfig.ts <WALLET_NAME>
```

- Add staking period:

```bash
npx ts-node scripts/admin/globalConfig/addStakingPeriod.ts <WALLET_NAME> <PERIOD> <APY>
```

- Create staking pool:

```bash
npx ts-node scripts/admin/stakingPool/createStakingPool.ts <WALLET_NAME> <PENALTY_RATE>
```

- Fetch staking pool data:

```bash
npx ts-node scripts/admin/stakingPool/fetchStakingPool.ts <WALLET_NAME> <PROGRAM_ADDRESS> <POOL_TOKEN>
```

### User

- Fetch staker data:

```bash
npx ts-node scripts/user/fetchStaker.ts <WALLET_NAME> <USER_ADDRESS> <PROGRAM_ADDRESS> <POOL_TOKEN>
```

### Token

- Create token:

```bash
npx ts-node scripts/token/createToken.ts <WALLET_PATH>
```

- Get token info:

```bash
npx ts-node scripts/token/getTokenInfo.ts <MINT_ADDRESS>
```

Example:

```bash
npx ts-node scripts/token/getTokenInfo.ts HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6
```

- Create ATA:

```bash
npx ts-node scripts/token/createAta.ts <TOKEN_ADDRESS> <TO_ADDRESS>
```

Example:

```bash
npx ts-node scripts/token/createAta.ts HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6 HYmKWGxhzZkgvi1aZ38VrYwyZXUvdGuaTQWeGZVAYdH3
```

- Mint tokens:

```bash
npx ts-node scripts/token/mintTokens.ts <TOKEN_ADDRESS> <AMOUNT> <TO_ADDRESS>
```

Example:

```bash
npx ts-node scripts/token/mintTokens.ts HcEGmdWfrWWf2YSoHdh76zwBW91gLnEM4WP2WkvsYmz6 1000 6mzK5YzTdvRuRgGsgJzZS89vevZjyurDpdQpdbrHMPmi
```

### Utils

- updateAnchorCluster: Update the cluster in Anchor.toml

```bash
npx ts-node scripts/utils/updateAnchorCluster.ts Devnet
```

- getPdas: Get the PDAs for the program to update them in the constants files

```bash
npx ts-node scripts/utils/getPdas.ts <WALLET_NAME>
```

### Scripts to add runtime accounts

```bash
./scripts/contract/add_runtime_accounts.sh -g <GLOBAL_CONFIG_ADDRESS> -s <STAKING_POOL_ADDRESS> -t <TARS_TOKEN_ADDRESS>
```
