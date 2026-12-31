import * as migration_20260802_094413_initial from './20260802_094413_initial';
import * as migration_20260921_093638_mcp_api_keys from './20260921_093638_mcp_api_keys';
import * as migration_20261130_065538_chaipro_0_5_4 from './20261130_065538_chaipro_0_5_4';
import * as migration_20261229_153610_mcp_oauth from './20261229_153610_mcp_oauth';
import * as migration_20261231_054334_chaipro_0_6_2 from './20261231_054334_chaipro_0_6_2';

export const migrations = [
  {
    up: migration_20260802_094413_initial.up,
    down: migration_20260802_094413_initial.down,
    name: '20260802_094413_initial',
  },
  {
    up: migration_20260921_093638_mcp_api_keys.up,
    down: migration_20260921_093638_mcp_api_keys.down,
    name: '20260921_093638_mcp_api_keys',
  },
  {
    up: migration_20261130_065538_chaipro_0_5_4.up,
    down: migration_20261130_065538_chaipro_0_5_4.down,
    name: '20261130_065538_chaipro_0_5_4',
  },
  {
    up: migration_20261229_153610_mcp_oauth.up,
    down: migration_20261229_153610_mcp_oauth.down,
    name: '20261229_153610_mcp_oauth',
  },
  {
    up: migration_20261231_054334_chaipro_0_6_2.up,
    down: migration_20261231_054334_chaipro_0_6_2.down,
    name: '20261231_054334_chaipro_0_6_2'
  },
];
