import type {TargetProfile} from '../config/platform-parity.js';
import type {ChartPersistenceAdapter} from '../scenarios/charts/chart-persistence.js';
import {factories as windows} from './chart-persistence-windows.js';
import {factories as macos} from './chart-persistence-macos.js';
import {factories as linux} from './chart-persistence-linux.js';

export type ChartPersistenceFactory=(profile:TargetProfile,runRoot:string)=>Promise<ChartPersistenceAdapter>;
export type ChartFactories=Partial<Record<TargetProfile['host'],ChartPersistenceFactory>>;

export function chartFactory(profile:TargetProfile) {
  return {windows,macos,linux}[profile.platform][profile.host];
}
