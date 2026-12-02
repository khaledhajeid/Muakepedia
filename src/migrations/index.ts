import * as migration_20261201_153452_initial from './20261201_153452_initial';
import * as migration_20261202_174721_p1_02_user_roles from './20261202_174721_p1_02_user_roles';
import * as migration_20261202_194239_p1_03_admin_2fa from './20261202_194239_p1_03_admin_2fa';

export const migrations = [
  {
    up: migration_20261201_153452_initial.up,
    down: migration_20261201_153452_initial.down,
    name: '20261201_153452_initial',
  },
  {
    up: migration_20261202_174721_p1_02_user_roles.up,
    down: migration_20261202_174721_p1_02_user_roles.down,
    name: '20261202_174721_p1_02_user_roles',
  },
  {
    up: migration_20261202_194239_p1_03_admin_2fa.up,
    down: migration_20261202_194239_p1_03_admin_2fa.down,
    name: '20261202_194239_p1_03_admin_2fa'
  },
];
