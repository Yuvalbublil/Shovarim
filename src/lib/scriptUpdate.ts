import type { Bootstrap } from '../api/types.ts';

/** The current Code.gs, for pasting into the Apps Script editor. */
export const CODE_GS_URL = 'https://raw.githubusercontent.com/Yuvalbublil/Shovarim/main/apps-script/dist/Code.gs';

/**
 * True when the deployed script is not the one this app was built with.
 * Scripts from before build ids send nothing, which also counts as outdated.
 */
export function scriptOutdated(boot: Pick<Bootstrap, 'scriptBuild'>) {
  return (boot.scriptBuild || '') !== __SCRIPT_BUILD__;
}
