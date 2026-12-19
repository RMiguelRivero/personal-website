import { flagsClient } from '@vercel/flags-core';

export async function isSnowOn(): Promise<boolean> {
  try {
    const { value } = await flagsClient.evaluate<boolean>('snow-effect', false);
    return value === true;
  } catch {
    return false;
  }
}
