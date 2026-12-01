import * as migration_20261201_153452_initial from './20261201_153452_initial';

export const migrations = [
  {
    up: migration_20261201_153452_initial.up,
    down: migration_20261201_153452_initial.down,
    name: '20261201_153452_initial'
  },
];
